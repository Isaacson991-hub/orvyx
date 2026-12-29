import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureMigrated } from "@/database";
import { sendMessage } from "@/core/chat";
import { processWithEngine } from "@/core/engine";
import { classifyTask } from "@/intelligence/task-classifier";
import { getProviderCapabilities, TASK_CATEGORIES } from "@/intelligence/provider-capabilities";
import { scoreCandidates } from "@/intelligence/provider-scoring";
import { listProviderDescriptors } from "@/intelligence/provider-registry";
import { getRoutingAnalytics, listProviderMetrics, listRecentDecisions } from "@/intelligence/routing-analytics";
import { buildSharedContext } from "@/intelligence/context-manager";
import { listProviderStatuses, updateProvider, PROVIDER_META } from "@/providers/service";
import { getUserSettings } from "@/lib/settings";
import { runWithFallback } from "@/intelligence/fallback-manager";
import type { ExecutionOutcome } from "@/intelligence/execution-manager";
import type { CandidateScore, TaskAnalysis } from "@/intelligence/types";
import { makeUser, resetDb } from "./helpers";

type ExternalId = "gemini" | "groq" | "openrouter";
type FetchImpl = (url: string, init: RequestInit) => Promise<Response> | Response;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function okGemini(text: string): Response {
  return jsonResponse({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { totalTokenCount: 60 } });
}

function okGroq(text: string): Response {
  return jsonResponse({ choices: [{ message: { content: text } }], usage: { total_tokens: 50 } });
}

function successFor(url: string, text: string): Response {
  return url.includes("generativelanguage.googleapis.com") ? okGemini(text) : okGroq(text);
}

async function makeConfiguredUser(providers: { id: ExternalId; model?: string; enabled?: boolean }[] = []) {
  const user = await makeUser("intel");
  for (const item of providers) {
    await updateProvider(user.id, item.id, {
      apiKey: `${item.id}-testkey-0123456789abcdef`,
      enabled: item.enabled ?? true,
      ...(item.model ? { model: item.model } : {}),
    });
  }
  return user;
}

function installFetch(impl: FetchImpl) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => impl(String(input), init ?? {}));
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("Inteligência Universal & Smart Routing Engine", () => {
  beforeAll(async () => {
    await resetDb();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1. solicitação simples: matemática vai ao motor local e pergunta aberta sem provedor declara limitação", async () => {
    const user = await makeConfiguredUser();
    const fetchMock = installFetch(() => {
      throw new Error("nenhuma chamada externa era esperada");
    });
    const math = await processWithEngine({ userId: user.id, message: "calcule 2 + 3" });
    expect(math.provider).toBe("local");
    expect(math.reply).toContain("5");
    expect(math.routing).toMatchObject({ strategy: "adaptive", status: "completed", attemptsCount: 1, estimatedCostUsd: 0 });
    expect(math.routing?.category).toBe("math_science");
    expect(math.routing?.reason.length).toBeGreaterThan(10);
    expect(math.routing?.candidates.some((c) => c.provider === "local" && c.selected)).toBe(true);

    const open = await processWithEngine({ userId: user.id, message: "o que é fotossíntese?" });
    expect(open.provider).toBe("local");
    expect(open.intent).toBe("limitation");
    expect(open.reply).toContain("motor local não interpretou");
    expect(open.routing?.status).toBe("completed_with_limitations");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("2. solicitação complexa: classificador marca alta complexidade e roteia para provedor externo ativo", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    let captured = "";
    const fetchMock = installFetch((url, init) => {
      captured = String(init.body ?? "");
      return successFor(url, "A computação quântica processa estados em superposição e usa portas lógicas quânticas. ".repeat(3));
    });
    const message =
      "Explique detalhadamente, passo a passo, como funciona a computação quântica e compare com a computação clássica em termos de velocidade e aplicações práticas.";
    const task = classifyTask(message);
    expect(task.complexity).toBe("high");
    const out = await processWithEngine({ userId: user.id, message });
    expect(out.provider).toBe("gemini");
    expect(out.routing?.complexity).toBe("high");
    expect(out.routing?.category).toBe("math_science");
    expect(out.routing?.attemptsCount).toBe(1);
    expect(out.routing?.strategy).toBe("adaptive");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(captured).toContain("computação quântica");
  });

  it("3. programação: análise local de código funciona e provedor externo pode responder quando selecionado", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const fetchMock = installFetch((url) => successFor(url, "A função tem risco de injeção: eval executa entrada dinâmica. Use validação e mantenha dependências atualizadas."));
    const codeMessage = "Revise este código:\n```js\nfunction x(a){ return eval(a); }\n```";
    const local = await processWithEngine({ userId: user.id, message: codeMessage });
    expect(local.provider).toBe("local");
    expect(local.intent).toBe("code");
    expect(local.toolsUsed).toContain("code.static_analysis");
    expect(fetchMock).not.toHaveBeenCalled();

    const manual = await processWithEngine({ userId: user.id, message: codeMessage, provider: "gemini" });
    expect(manual.provider).toBe("gemini");
    expect(manual.intent).toBe("code");
    expect(manual.routing?.category).toBe("programming");
    expect(manual.routing?.attemptsCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("4. matemática: cálculo exato local e seleção manual do provedor externo para a mesma categoria", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const fetchMock = installFetch((url) => successFor(url, "O resultado de 6 * 7 é 42."));
    const local = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "auto" });
    expect(local.provider).toBe("local");
    expect(local.reply).toContain("42");
    expect(local.structured).toMatchObject({ kind: "math" });
    expect(fetchMock).not.toHaveBeenCalled();

    const manual = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "gemini" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(manual.provider).toBe("gemini");
    expect(manual.intent).toBe("math");
    expect(manual.reply).toContain("42");
    expect(manual.routing?.status).toBe("completed");
  });

  it("5. escrita criativa: sem capacidade local de texto livre, roteamento adaptativo usa provedor externo", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    let captured = "";
    const fetchMock = installFetch((url, init) => {
      captured = String(init.body ?? "");
      return successFor(url, "Gatos astronautas flutuam além do azul,\npatas leves no silêncio sem gravidade.\nMiam estrelas, caçam cometas de prata,\ne voltam ao colo com a cauda em órbita.");
    });
    const out = await processWithEngine({ userId: user.id, message: "Escreva um poema criativo sobre gatos astronautas" });
    expect(out.provider).toBe("gemini");
    expect(out.intent).toBe("conversation");
    expect(out.routing?.category).toBe("writing_creativity");
    expect(out.routing?.attemptsCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(captured).toContain("gatos astronautas");
  });

  it("6. análise de dados: CSV usa ferramenta local mesmo com provedor ativo e provedores seguem elegíveis", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const fetchMock = installFetch(() => {
      throw new Error("CSV determinístico não deve chamar provedor externo no modo automático");
    });
    const out = await processWithEngine({
      userId: user.id,
      message: "Analise este CSV:\n\n```csv\nproduto,preco\nA,10\nB,20\nC,30\n```",
    });
    expect(out.provider).toBe("local");
    expect(out.intent).toBe("csv");
    expect(out.structured?.kind).toBe("csv");
    expect(out.toolsUsed).toContain("data.csv");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(out.routing?.category).toBe("data_analysis");

    // Elegibilidade universal: todos os provedores pontuam em todas as categorias, sem bloqueio por assunto.
    const descriptors = await listProviderDescriptors(user.id);
    const baseTask: TaskAnalysis = {
      category: "data_analysis",
      complexity: "medium",
      intentKind: "question",
      localIntent: "limitation",
      requiredCapabilities: ["data_analysis"],
      requestedFormat: "text",
      needsTools: false,
      localCanHandle: false,
      estimatedInputTokens: 200,
      expectedOutputTokens: 500,
      reasons: [],
    };
    for (const category of TASK_CATEGORIES) {
      const scores = scoreCandidates({ task: { ...baseTask, category }, descriptors, metrics: new Map() });
      expect(scores.map((s) => s.provider).sort()).toEqual(["gemini", "groq", "local", "openrouter"]);
      const external = scores.find((s) => s.provider === "gemini")!;
      expect(external.compatibility).toBeGreaterThan(0.7);
      expect(external.technicalFit).toBe(true);
    }
  });

  it("7. conversação geral: usa provedor externo quando ativo e mantém o contexto", async () => {
    const user = await makeConfiguredUser([{ id: "groq" }]);
    let capturedBody: { messages?: { role: string; content: string }[] } = {};
    const fetchMock = installFetch((url, init) => {
      capturedBody = JSON.parse(String(init.body ?? "{}"));
      return successFor(url, "Conversar sobre o cotidiano ajuda a organizar ideias e reduzir o estresse. Posso ajudar com um plano simples para a sua semana.");
    });
    const out = await processWithEngine({
      userId: user.id,
      message: "Quero apenas conversar sobre como estou me sentindo hoje.",
      history: [
        { role: "user", content: "Estou com muitas tarefas esta semana." },
        { role: "assistant", content: "Vamos priorizar o essencial." },
      ],
    });
    expect(out.provider).toBe("groq");
    expect(out.intent).toBe("conversation");
    expect(out.routing?.category).toBe("general_conversation");
    expect(out.routing?.attemptsCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedBody.messages?.some((m) => m.content.includes("muitas tarefas"))).toBe(true);
    expect(capturedBody.messages?.some((m) => m.content.includes("como estou me sentindo hoje"))).toBe(true);
  });

  it("8. motor local sem internet: funciona completo para tarefas reais e não simula LLM", async () => {
    const user = await makeConfiguredUser();
    const fetchMock = installFetch(() => {
      throw new Error("sem internet não deve chamar rede");
    });
    const math = await processWithEngine({ userId: user.id, message: "calcule (12 + 8) * 3 / 4" });
    expect(math.provider).toBe("local");
    expect(math.reply).toContain("15");
    const memory = await processWithEngine({ userId: user.id, message: "lembre que prefiro respostas diretas" });
    expect(memory.intent).toBe("memory_save");
    const smalltalk = await processWithEngine({ userId: user.id, message: "oi" });
    expect(smalltalk.intent).toBe("smalltalk");
    const open = await processWithEngine({ userId: user.id, message: "escreva uma reflexão filosófica sobre o tempo" });
    expect(open.provider).toBe("local");
    expect(open.intent).toBe("limitation");
    expect(open.reply).toContain("não gera texto livre");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("9. provedor indisponível: seleção manual inativa cai para motor local com aviso e cooldown após falhas", async () => {
    const user = await makeConfiguredUser([{ id: "gemini", enabled: false }]);
    const fetchMock = installFetch(() => {
      throw new Error("provedor inativo não deve ser chamado");
    });
    const out = await processWithEngine({ userId: user.id, message: "Converse comigo sobre astronomia", provider: "gemini" });
    expect(out.provider).toBe("local");
    expect(out.intent).toBe("limitation");
    expect(out.notice).toContain("Google Gemini");
    expect(out.notice).toContain("não está ativo");
    expect(out.routing?.attemptsCount).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();

    // Cooldown: duas falhas recentes colam o provedor em espera curta e o roteador prefere outro ativo.
    const user2 = await makeConfiguredUser([{ id: "gemini" }, { id: "groq" }]);
    let geminiCalls = 0;
    const mock = installFetch((url) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        return Promise.reject(new Error("network down"));
      }
      return okGroq("Resposta do Groq com qualidade suficiente para a conversa solicitada.");
    });
    const prompt = "Me fale sobre hábitos de estudo.";
    const first = await processWithEngine({ userId: user2.id, message: prompt, provider: "gemini" });
    expect(first.provider).toBe("groq");
    expect(first.fallbackFrom).toBe("gemini");
    await processWithEngine({ userId: user2.id, message: prompt, provider: "gemini" });
    expect(geminiCalls).toBe(2);
    const third = await processWithEngine({ userId: user2.id, message: prompt, provider: "auto" });
    expect(third.provider).toBe("groq");
    expect(third.routing?.attemptsCount).toBe(1);
    expect(third.routing?.candidates.find((c) => c.provider === "gemini")?.coolingDown).toBe(true);
    const metrics = await listProviderMetrics(user2.id, "gemini");
    expect(metrics.find((m) => m.category === "*")?.consecutive_failures).toBeGreaterThanOrEqual(2);
    expect(mock.mock.calls.filter(([url]) => String(url).includes("generativelanguage")).length).toBe(2);
  });

  it("10. falha durante a solicitação: registra falha, troca de provedor e não duplica mensagens", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }, { id: "groq" }]);
    const fetchMock = installFetch((url) => {
      if (url.includes("generativelanguage.googleapis.com")) return Promise.reject(new Error("network down"));
      return okGroq("Uma resposta completa do Groq explicando a diferença entre os conceitos com clareza e exemplos.");
    });
    const sent = await sendMessage(user.id, {
      message: "Explique detalhadamente a diferença entre os dois conceitos e dê exemplos.",
      provider: "auto",
    });
    expect(sent.result.provider).toBe("groq");
    expect(sent.result.fallbackFrom).toBe("gemini");
    expect(sent.result.notice).toContain("Google Gemini");
    expect(sent.result.routing?.status).toBe("completed_with_fallback");
    expect(sent.result.routing?.attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["gemini:failed", "groq:success"]);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("generativelanguage")).length).toBe(1);
    const db = await ensureMigrated();
    const messages = await db.all<{ role: string }>("SELECT role FROM messages WHERE conversation_id = ? AND user_id = ?", [sent.conversation.id, user.id]);
    expect(messages.map((m) => m.role).sort()).toEqual(["assistant", "user"]);
  });

  it("11. alternância entre provedores: métricas observadas mudam a escolha nas chamadas seguintes", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }, { id: "groq" }]);
    let geminiCount = 0;
    const fetchMock = installFetch((url) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCount++;
        if (geminiCount === 1) return okGemini("Primeira resposta do Gemini com conteúdo educado e claro sobre o tema solicitado.");
        return Promise.reject(new Error("network down"));
      }
      return okGroq("Resposta do Groq com conteúdo educado, claro e suficiente sobre o tema solicitado.");
    });
    const prompt = "Escreva uma explicação detalhada sobre o tema proposto para um público iniciante.";
    const first = await processWithEngine({ userId: user.id, message: prompt });
    expect(first.provider).toBe("gemini");
    const second = await processWithEngine({ userId: user.id, message: prompt });
    expect(second.provider).toBe("groq");
    expect(second.fallbackFrom).toBe("gemini");
    const geminiMetric = (await listProviderMetrics(user.id, "gemini")).find((m) => m.category === "*");
    expect(geminiMetric).toMatchObject({ attempts: 2, successes: 1, failures: 1 });
    const groqMetric = (await listProviderMetrics(user.id, "groq")).find((m) => m.category === "*");
    expect(groqMetric).toMatchObject({ attempts: 1, successes: 1, failures: 0 });
    const third = await processWithEngine({ userId: user.id, message: prompt });
    expect(third.provider).toBe("groq");
    expect(third.routing?.attemptsCount).toBe(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("generativelanguage.googleapis.com")).length).toBe(2);
  });

  it("12. seleção manual: motor local nunca chama provedor externo; provedor externo responde a qualquer categoria", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const fetchMock = installFetch((url) => successFor(url, "Resposta externa criativa e completa sobre filosofia, com argumentos claros."));
    const prompt = "Faça uma análise filosófica sobre a liberdade e o livre-arbítrio.";
    const local = await processWithEngine({ userId: user.id, message: prompt, provider: "local" });
    expect(local.provider).toBe("local");
    expect(local.intent).toBe("limitation");
    expect(local.routing?.strategy).toBe("single");
    expect(local.routing?.attemptsCount).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();

    const manual = await processWithEngine({ userId: user.id, message: prompt, provider: "gemini" });
    expect(manual.provider).toBe("gemini");
    expect(manual.routing?.strategy).toBe("single");
    expect(manual.routing?.category).toBe("philosophy_reasoning");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("13. memória compartilhada: provedor externo recebe memória relevante, histórico e segredos são redigidos", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    await processWithEngine({ userId: user.id, message: "lembre que prefiro relatórios com números antes do texto e respostas objetivas" });
    let captured = "";
    installFetch((url, init) => {
      captured = String(init.body ?? "");
      return successFor(url, "Vou organizar o relatório começando pelos números principais, como você prefere.");
    });
    const out = await processWithEngine({
      userId: user.id,
      message: "Como posso melhorar meus relatórios? Minha senha: SegredoSuper123",
      history: [
        { role: "user", content: "Estou preparando o relatório trimestral de vendas." },
        { role: "assistant", content: "Posso ajudar com a estrutura." },
      ],
    });
    expect(out.provider).toBe("gemini");
    expect(captured).toContain("números antes do texto");
    expect(captured).toContain("relatório trimestral");
    expect(captured).not.toContain("SegredoSuper123");
    expect(captured).toContain("[REDIGIDO");
    expect(out.routing?.context?.memoryItems).toBeGreaterThan(0);
    expect(out.routing?.context?.redactions).toBeGreaterThan(0);
    expect(out.limitations?.join(" ")).toContain("redigido");
  });

  it("14. contexto longo: corta histórico pelo orçamento de tokens, gera resumo e preserva a mensagem atual", async () => {
    const user = await makeConfiguredUser([{ id: "openrouter", model: "modelo/desconhecido-teste" }]);
    let capturedBody: { messages?: { role: string; content: string }[] } = {};
    installFetch((url, init) => {
      capturedBody = JSON.parse(String(init.body ?? "{}"));
      return okGroq("Resposta breve com resumo coerente do histórico longo fornecido.");
    });
    const longHistory = Array.from({ length: 60 }, (_, index) => ({
      role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `Turno ${index}: ${"conteúdo de contexto longo para testar o limite de tokens. ".repeat(20)}`,
    }));
    const message = "Explique brevemente o que foi conversado até agora.";
    const out = await processWithEngine({ userId: user.id, message, history: longHistory, provider: "auto" });
    expect(out.provider).toBe("openrouter");
    expect(out.routing?.context?.truncatedHistory).toBeGreaterThan(0);
    expect(out.routing?.context?.estimatedTokens).toBeLessThanOrEqual(16_384);
    const systemMessage = capturedBody.messages?.[0]?.content ?? "";
    expect(systemMessage).toContain("Resumo do início da conversa");
    const sentTurns = (capturedBody.messages ?? []).slice(1);
    expect(sentTurns.length).toBeLessThan(61);
    expect(sentTurns[sentTurns.length - 1]?.content).toContain("Explique brevemente o que foi conversado");
    // Verificação direta do ContextManager com janela menor.
    const caps = getProviderCapabilities("openrouter", "modelo/desconhecido-teste");
    expect(caps.contextWindow).toBe(16_384);
    const built = await buildSharedContext({ userId: user.id, message, history: longHistory, memoryEnabled: true, capabilities: caps, task: classifyTask(message) });
    expect(built.truncatedHistory).toBeGreaterThan(0);
    expect(built.turns[built.turns.length - 1]).toEqual({ role: "user", content: message });
  });

  it("15. ausência de provedores externos: roteamento adaptativo usa o motor local sem erro e declara limites", async () => {
    const user = await makeConfiguredUser();
    const fetchMock = installFetch(() => {
      throw new Error("sem provedores externos");
    });
    const out = await processWithEngine({ userId: user.id, message: "Qual a capital da França?" });
    expect(out.provider).toBe("local");
    expect(out.intent).toBe("limitation");
    expect(out.reply.length).toBeGreaterThan(40);
    expect(out.routing).toMatchObject({ strategy: "adaptive", status: "completed_with_limitations", attemptsCount: 1 });
    expect(out.routing?.candidates.filter((c) => c.available).map((c) => c.provider)).toEqual(["local"]);
    expect(out.routing?.candidates.filter((c) => !c.available).length).toBe(3);
    expect(fetchMock).not.toHaveBeenCalled();
    const statuses = await listProviderStatuses(user.id);
    expect(statuses.providers.filter((p) => p.id !== "local" && p.available)).toHaveLength(0);
  });

  it("avaliação e recuperação: formato JSON inválido é rejeitado e o próximo provedor assume", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }, { id: "groq" }]);
    const fetchMock = installFetch((url) => {
      if (url.includes("generativelanguage.googleapis.com")) return okGemini("Aqui está um texto livre sem JSON nenhum sobre o assunto.");
      return okGroq('{"resumo": "Resultado válido", "itens": [1, 2, 3]}');
    });
    const out = await processWithEngine({
      userId: user.id,
      message: "Explique o resultado em formato JSON válido.",
    });
    expect(out.provider).toBe("groq");
    expect(out.fallbackFrom).toBe("gemini");
    expect(out.routing?.evaluation?.ok).toBe(true);
    expect(out.routing?.attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["gemini:inadequate", "groq:success"]);
    expect(out.routing?.attempts[0]?.reason).toContain("formato");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sem loop infinito: todas as tentativas são limitadas e registradas", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }, { id: "groq" }, { id: "openrouter" }]);
    const fetchMock = installFetch(() => Promise.reject(new Error("network down")));
    const out = await processWithEngine({ userId: user.id, message: "Escreva um texto criativo sobre viagens no tempo e explique as ideias." });
    expect(out.provider).toBe("local");
    expect(out.intent).toBe("limitation");
    expect(out.routing?.attemptsCount).toBeLessThanOrEqual(3);
    // No máximo dois provedores externos por solicitação, e o motor local sempre por último.
    expect(out.routing?.attempts).toHaveLength(3);
    expect(out.routing?.attempts[2]?.provider).toBe("local");
    expect(out.routing?.attempts.map((a) => a.provider)).not.toContain(undefined);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(out.routing?.status).toBe("completed_with_limitations");
    expect(out.reply).toContain("[Fallback local]");
    expect(out.notice).toContain("falhou");
  });

  it("analytics: persiste decisões e métricas isoladas por usuário e expõe resumo", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const other = await makeConfiguredUser([{ id: "gemini" }]);
    installFetch((url) => successFor(url, "Resposta observada com conteúdo suficiente para a análise de roteamento."));
    await processWithEngine({ userId: user.id, message: "Explique um conceito interessante de história." });
    const decisions = await listRecentDecisions(user.id, 10);
    expect(decisions.length).toBeGreaterThanOrEqual(1);
    expect(decisions[0].selectedProvider).toBe("gemini");
    expect(decisions[0].candidates.length).toBeGreaterThanOrEqual(4);
    expect(decisions[0].attempts.length).toBeGreaterThanOrEqual(1);
    const analytics = await getRoutingAnalytics(user.id);
    expect(analytics.providers.find((p) => p.provider === "gemini")?.attempts).toBeGreaterThanOrEqual(1);
    expect(analytics.providers.find((p) => p.provider === "gemini")?.neutral).toBe(false);
    expect(analytics.totals.decisions).toBeGreaterThanOrEqual(1);
    expect(await listRecentDecisions(other.id, 10)).toHaveLength(0);
    const otherAnalytics = await getRoutingAnalytics(other.id);
    expect(otherAnalytics.providers.every((p) => p.attempts === 0)).toBe(true);
  });

  it("configuração: estratégia de roteamento persiste e Local First tenta o motor local primeiro", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const fetchMock = installFetch((url) => successFor(url, "Resposta externa após o motor local declarar limitação para a tarefa."));
    await processWithEngine({ userId: user.id, message: "Explique um tema de psicologia." }); // aquece histórico
    const settings = await getUserSettings(user.id);
    expect(settings.routingStrategy).toBe("adaptive");
    const updated = await (await import("@/lib/settings")).updateUserSettings(user.id, { routingStrategy: "local_first" });
    expect(updated.routingStrategy).toBe("local_first");
    const localFirst = await processWithEngine({ userId: user.id, message: "Explique um conceito de psicologia cognitiva." });
    expect(localFirst.routing?.strategy).toBe("local_first");
    expect(localFirst.routing?.attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["local:inadequate", "gemini:success"]);
    expect(localFirst.provider).toBe("gemini");
    expect(localFirst.routing?.status).toBe("completed_with_fallback");
    expect(fetchMock).toHaveBeenCalled();
    // Single Provider: provedor padrão externo ativo vira primeira escolha.
    await updateProvider(user.id, "gemini", { isDefault: true });
    const single = await processWithEngine({ userId: user.id, message: "Explique outro conceito de psicologia." });
    expect(single.routing?.strategy).toBe("single");
    expect(single.provider).toBe("gemini");
    expect(single.routing?.attemptsCount).toBe(1);
    // Descrição de capacidades: provedores diferem em janela de contexto e custo, não em elegibilidade.
    const capsA = getProviderCapabilities("gemini", PROVIDER_META.gemini.defaultModel);
    const capsB = getProviderCapabilities("groq", PROVIDER_META.groq.defaultModel);
    expect(capsA.contextWindow).not.toBe(capsB.contextWindow);
    expect(capsA.estimateCostUsd(1000, 1000)).not.toBeNull();
    // Modelo na tabela de referência tem custo estimado; modelo fora da tabela retorna null (sem inventar preço).
    expect(getProviderCapabilities("groq", "llama-3.3-70b-versatile").estimateCostUsd(1000, 1000)).not.toBeNull();
    expect(capsB.estimateCostUsd(1000, 1000)).toBeNull();
    expect(getProviderCapabilities("gemini", "modelo-desconhecido").estimateCostUsd(1000, 1000)).toBeNull();
    const requiredChecks = await listProviderDescriptors(user.id);
    expect(requiredChecks.find((d) => d.id === "local")?.available).toBe(true);
  });

  it("pontuação: histórico local em matemática não supera provedor externo em texto livre", async () => {
    const user = await makeConfiguredUser([{ id: "gemini" }]);
    const math = await processWithEngine({ userId: user.id, message: "calcule 8 * 8" });
    expect(math.provider).toBe("local");
    const fetchMock = installFetch((url) =>
      successFor(url, "A luz azul do Sol é espalhada pelas moléculas do ar com muito mais intensidade do que as outras cores. Por isso o céu parece azul durante o dia."),
    );
    const out = await processWithEngine({ userId: user.id, message: "Explique em uma frase por que o céu é azul." });
    expect(out.provider).toBe("gemini");
    expect(out.routing?.attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["gemini:success"]);
    const localScore = out.routing?.candidates.find((c) => c.provider === "local")?.score ?? 1;
    const geminiScore = out.routing?.candidates.find((c) => c.provider === "gemini")?.score ?? 0;
    expect(geminiScore).toBeGreaterThan(localScore);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rede de segurança: limitação local é devolvida em vez de erro externo quando todos falham", async () => {
    const local = { provider: "local", name: "Motor local ORVYX", descriptor: { kind: "local", model: "orvyx-local-v1" } } as unknown as CandidateScore;
    const external = { provider: "gemini", name: "Google Gemini", descriptor: { kind: "external", model: "gemini-2.5-flash" } } as unknown as CandidateScore;
    const baseOutcome = {
      provider: "local",
      kind: "local",
      providerName: "Motor local ORVYX",
      model: "orvyx-local-v1",
      reply: "O motor local não interpretou esta solicitação como uma tarefa determinística e não gera texto livre.",
      intent: "limitation",
      agents: [],
      toolsUsed: [],
      estimatedCostUsd: 0,
      latencyMs: 5,
      localResult: {
        provider: "local",
        model: "orvyx-local-v1",
        intent: "limitation",
        reply: "O motor local não interpretou esta solicitação como uma tarefa determinística e não gera texto livre.",
        agents: [],
        toolsUsed: [],
      },
    } as unknown as ExecutionOutcome;
    const failedExternal = {
      ...baseOutcome,
      provider: "gemini",
      kind: "external",
      providerName: "Google Gemini",
      model: "gemini-2.5-flash",
      reply: "",
      error: "Chave inválida (HTTP 401).",
      errorKind: "provider_error",
      localResult: undefined,
    } as unknown as ExecutionOutcome;
    const result = await runWithFallback({
      ordered: [local, external],
      task: classifyTask("Explique um tema aberto."),
      maxAttempts: 2,
      execute: async (candidate) => (candidate.provider === "local" ? baseOutcome : failedExternal),
    });
    expect(result.outcome.provider).toBe("local");
    expect(result.outcome.error).toBeUndefined();
    expect(result.selected.provider).toBe("local");
    expect(result.attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["local:inadequate", "gemini:failed"]);
    expect(result.fallbackUsed).toBe(true);
    expect(result.evaluation.ok).toBe(false);
  });
});
