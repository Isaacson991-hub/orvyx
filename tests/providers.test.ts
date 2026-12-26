import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getUserSettings, updateUserSettings } from "@/lib/settings";
import { listProviderStatuses, resolveProvider, testProvider, updateProvider, PROVIDER_META } from "@/providers/service";
import { callExternalProvider } from "@/providers/external";
import { processWithEngine } from "@/core/engine";
import { ensureMigrated } from "@/database";
import { makeUser, resetDb } from "./helpers";

const GEMINI_KEY = "AIzaSyTESTKEY-0123456789abcdef";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("provedores externos opcionais e criptografia", () => {
  let user: { id: string };

  beforeAll(async () => {
    await resetDb();
    user = await makeUser("prov");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("criptografa e descriptografa com AES-256-GCM e usa IV aleatório", async () => {
    const a = await encryptSecret("segredo-123");
    const b = await encryptSecret("segredo-123");
    expect(a).toMatch(/^v1\./);
    expect(a).not.toBe(b);
    expect(a).not.toContain("segredo-123");
    expect(await decryptSecret(a)).toBe("segredo-123");
    expect(await decryptSecret(b)).toBe("segredo-123");
    await expect(decryptSecret("v1.invalido.invalido")).rejects.toBeTruthy();
    const tampered = `${a.slice(0, -2)}${a.endsWith("AA") ? "BB" : "AA"}`;
    await expect(decryptSecret(tampered)).rejects.toBeTruthy();
  });

  it("salva chave criptografada, nunca a devolve e mantém o motor local como padrão automático", async () => {
    const initial = await listProviderStatuses(user.id);
    expect(initial.defaultProvider).toBe("auto");
    expect(initial.providers).toHaveLength(4);
    expect(initial.providers.find((p) => p.id === "local")).toMatchObject({ enabled: true, available: true, status: "ready" });
    expect(initial.providers.find((p) => p.id === "gemini")).toMatchObject({ enabled: false, hasKey: false, status: "not_configured" });
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    expect(await resolveProvider(user.id, "gemini")).toMatchObject({ provider: "local" });

    const status = await updateProvider(user.id, "gemini", { apiKey: GEMINI_KEY, enabled: true, model: "gemini-2.5-flash" });
    expect(status).toMatchObject({ id: "gemini", enabled: true, available: true, hasKey: true, model: "gemini-2.5-flash", status: "configured" });
    expect(JSON.stringify(await listProviderStatuses(user.id))).not.toContain(GEMINI_KEY);
    const row = await (await ensureMigrated()).get<{ api_key_encrypted: string }>("SELECT api_key_encrypted FROM providers WHERE user_id = ? AND provider = 'gemini'", [user.id]);
    expect(row?.api_key_encrypted).toMatch(/^v1\./);
    expect(row?.api_key_encrypted).not.toContain(GEMINI_KEY);
    expect(await decryptSecret(row!.api_key_encrypted)).toBe(GEMINI_KEY);

    // Provedor ativo não vira padrão sozinho; "automático" continua no motor local.
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    expect(await resolveProvider(user.id, "gemini")).toMatchObject({ provider: "gemini" });
    // URL base é fixa por segurança.
    await expect(updateProvider(user.id, "gemini", { baseUrl: "https://evil.example.com" })).rejects.toMatchObject({ status: 400 });
    // Desativar com chave presente não apaga a chave.
    const disabled = await updateProvider(user.id, "gemini", { enabled: false });
    expect(disabled).toMatchObject({ enabled: false, available: false, hasKey: true, status: "disabled" });
    await expect(updateProvider(user.id, "gemini", { isDefault: true })).rejects.toMatchObject({ status: 400 });
    // Chave curta é recusada.
    await expect(updateProvider(user.id, "gemini", { apiKey: "curta" })).rejects.toMatchObject({ status: 400 });
    await expect(updateProvider(user.id, "local", { enabled: true })).rejects.toMatchObject({ status: 400 });
    await updateProvider(user.id, "gemini", { enabled: true });
  });

  it("testa conexão com fetch simulado e persiste o resultado", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }], usageMetadata: { totalTokenCount: 5 } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await testProvider(user.id, "gemini");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Conexão");
    expect(result.message).toContain("OK");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    const calledUrl = String((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(calledUrl).toContain("generativelanguage.googleapis.com");
    expect(calledUrl).toContain("key=");
    expect(calledUrl).toContain("generateContent");
    const status = await listProviderStatuses(user.id);
    expect(status.providers.find((p) => p.id === "gemini")).toMatchObject({ lastStatus: "ok", lastError: null });
    expect(JSON.stringify(status)).not.toContain(GEMINI_KEY);

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "API key not valid: AIzaSyTESTKEY-0123456789abcdef" } }, 401)));
    const failed = await testProvider(user.id, "gemini");
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("HTTP 401");
    const afterFail = await listProviderStatuses(user.id);
    const gemini = afterFail.providers.find((p) => p.id === "gemini")!;
    expect(gemini.lastStatus).toBe("error");
    expect(gemini.lastError).not.toContain(GEMINI_KEY);
    // Falha de autenticação é erro de configuração: fica indisponível para seleção automática.
    expect(gemini.lastErrorKind).toBe("auth");
    expect(gemini.available).toBe(false);
  });

  it("modelo inexistente bloqueia seleção; erro temporário (429) não bloqueia", async () => {
    const statusUser = await makeUser("prov-health");
    await updateProvider(statusUser.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "model_not_found" } }, 404)));
    const missing = await testProvider(statusUser.id, "groq");
    expect(missing).toMatchObject({ ok: false, errorKind: "not_found" });
    let status = (await listProviderStatuses(statusUser.id)).providers.find((p) => p.id === "groq")!;
    expect(status).toMatchObject({ lastErrorKind: "not_found", available: false, status: "error" });

    // Trocar a chave limpa o estado de saúde e permite novo teste.
    await updateProvider(statusUser.id, "groq", { apiKey: "gsk_testkey_0123456789abcdeF" });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "rate limit" } }, 429)));
    const limited = await testProvider(statusUser.id, "groq");
    expect(limited).toMatchObject({ ok: false, errorKind: "rate_limit" });
    status = (await listProviderStatuses(statusUser.id)).providers.find((p) => p.id === "groq")!;
    expect(status).toMatchObject({ lastErrorKind: "rate_limit", available: true, status: "configured" });
  });

  it("usa provedor externo para conversa aberta e faz fallback honesto em falha", async () => {
    // Limpa a falha de autenticação do teste anterior, como o usuário faria ao reconfigurar a chave.
    await updateProvider(user.id, "gemini", { apiKey: GEMINI_KEY });
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        candidates: [{ content: { parts: [{ text: "Resposta externa de teste sobre astronomia." }] } }],
        usageMetadata: { totalTokenCount: 42 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const external = await processWithEngine({ userId: user.id, message: "conte algo interessante sobre astronomia", provider: "gemini" });
    expect(external.provider).toBe("gemini");
    expect(external.intent).toBe("conversation");
    expect(external.reply).toBe("Resposta externa de teste sobre astronomia.");
    expect(external.totalTokens).toBe(42);
    expect(external.model).toBe("gemini-2.5-flash");

    // Liberdade universal: a seleção manual envia qualquer categoria ao provedor escolhido.
    // A resposta simulada não contém valor numérico; a avaliação rejeita e o motor local resolve no fallback.
    const callCount = fetchMock.mock.calls.length;
    const manualMath = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "gemini" });
    expect(fetchMock.mock.calls.length).toBe(callCount + 1);
    expect(manualMath.provider).toBe("local");
    expect(manualMath.reply).toContain("42");
    expect(manualMath.fallbackFrom).toBe("gemini");
    expect(manualMath.notice).toContain("falhou");
    expect(manualMath.routing?.status).toBe("completed_with_fallback");
    expect(manualMath.routing?.attempts.map((attempt) => attempt.provider)).toEqual(["gemini", "local"]);
    // No modo automático, a tarefa determinística é resolvida pelo motor local sem chamar provedor externo.
    const autoMath = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "auto" });
    expect(autoMath.provider).toBe("local");
    expect(autoMath.reply).toContain("42");
    expect(fetchMock.mock.calls.length).toBe(callCount + 1);
    expect(autoMath.routing?.attemptsCount).toBe(1);

    // Falha do provedor: fallback local com aviso explícito, sem simular a resposta externa.
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    const fallback = await processWithEngine({ userId: user.id, message: "escreva uma reflexão livre sobre o tempo", provider: "gemini" });
    expect(fallback.provider).toBe("local");
    expect(fallback.intent).toBe("limitation");
    expect(fallback.fallbackFrom).toBe("gemini");
    expect(fallback.notice).toContain("falhou");
    expect(fallback.reply).toContain("[Fallback local]");
    expect(fallback.limitations?.join(" ")).toContain("falhou");
  });

  it("usa um modelo Groq disponível como padrão quando nenhum é informado", async () => {
    expect(PROVIDER_META.groq.defaultModel).toBe("openai/gpt-oss-120b");
    const other = await makeUser("prov-groq");
    const status = await updateProvider(other.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true });
    expect(status.model).toBe("openai/gpt-oss-120b");
  });

  it("define provedor padrão, volta ao automático ao desativar e isola configurações", async () => {
    const other = await makeUser("prov-other");
    await updateProvider(user.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true, isDefault: true });
    expect((await getUserSettings(user.id)).defaultProvider).toBe("groq");
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "groq", requested: "auto" });
    // O motor local continua disponível mesmo quando outro provedor é o padrão.
    expect((await listProviderStatuses(user.id)).providers.find((p) => p.id === "local")).toMatchObject({ available: true, status: "ready" });
    expect((await getUserSettings(other.id)).defaultProvider).toBe("auto");
    expect(await resolveProvider(other.id, "auto")).toMatchObject({ provider: "local" });

    const disabled = await updateProvider(user.id, "groq", { enabled: false });
    expect(disabled.available).toBe(false);
    expect((await getUserSettings(user.id)).defaultProvider).toBe("auto");
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });

    await updateUserSettings(user.id, { defaultProvider: "local" });
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    await updateUserSettings(other.id, { memoryEnabled: false });
    expect((await getUserSettings(other.id)).memoryEnabled).toBe(false);
    expect((await getUserSettings(user.id)).memoryEnabled).toBe(true);
  });

  it("Gemini 2.5 Flash desliga o modo thinking e ignora partes de raciocínio interno", async () => {
    let sentBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  { text: "Pensamento interno que não deve aparecer.", thought: true },
                  { text: "Resposta utilizável do Gemini." },
                ],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { totalTokenCount: 33 },
        });
      }),
    );
    const reply = await callExternalProvider(
      "gemini",
      { apiKey: "AIzaSyTESTKEY-0123456789abcdef", model: "gemini-2.5-flash", baseUrl: PROVIDER_META.gemini.defaultBaseUrl },
      { system: "contexto", turns: [{ role: "user", content: "olá" }] },
    );
    expect(reply.text).toBe("Resposta utilizável do Gemini.");
    expect(reply.text).not.toContain("Pensamento interno");
    expect(reply.totalTokens).toBe(33);
    const config = (sentBody as unknown as { generationConfig: { thinkingConfig?: { thinkingBudget?: number } } }).generationConfig;
    expect(config.thinkingConfig?.thinkingBudget).toBe(0);
  });

  it("classifica falhas do provedor: 401 auth, 403 permission, 404 not_found, 429 rate_limit, 5xx unavailable", async () => {
    const config = { apiKey: "gsk_testkey_0123456789abcdef", model: "openai/gpt-oss-120b", baseUrl: PROVIDER_META.groq.defaultBaseUrl };
    const cases: [number, string][] = [
      [401, "auth"],
      [403, "permission"],
      [404, "not_found"],
      [429, "rate_limit"],
      [503, "unavailable"],
    ];
    for (const [status, kind] of cases) {
      vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "upstream detail" } }, status)));
      await expect(
        callExternalProvider("groq", config, { system: "", turns: [{ role: "user", content: "oi" }] }),
      ).rejects.toMatchObject({ kind, status });
    }
    // O Google devolve HTTP 400 com API_KEY_INVALID para chave inválida; precisa ser tratado como autenticação.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } },
          400,
        ),
      ),
    );
    await expect(
      callExternalProvider(
        "gemini",
        { apiKey: GEMINI_KEY, model: "gemini-2.5-flash", baseUrl: PROVIDER_META.gemini.defaultBaseUrl },
        { system: "", turns: [{ role: "user", content: "oi" }] },
      ),
    ).rejects.toMatchObject({ kind: "auth", status: 400 });
    // OpenRouter devolve HTTP 400 com "is not a valid model ID" para modelo inexistente.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { message: "modelo-x is not a valid model ID", code: 400 } }, 400)),
    );
    await expect(
      callExternalProvider(
        "openrouter",
        { apiKey: "sk-or-test-0123456789", model: "modelo-x", baseUrl: PROVIDER_META.openrouter.defaultBaseUrl },
        { system: "", turns: [{ role: "user", content: "oi" }] },
      ),
    ).rejects.toMatchObject({ kind: "not_found", status: 400 });
  });

  it("Groq usa max_completion_tokens e trata resposta vazia como falha explícita", async () => {
    const sentBodies: { max_completion_tokens?: number; max_tokens?: number }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        sentBodies.push(JSON.parse(String(init.body)) as { max_completion_tokens?: number; max_tokens?: number });
        return jsonResponse({ choices: [{ message: { content: null, reasoning: "apenas raciocínio" } }] });
      }),
    );
    const config = { apiKey: "gsk_testkey_0123456789abcdef", model: "openai/gpt-oss-120b", baseUrl: PROVIDER_META.groq.defaultBaseUrl };
    await expect(
      callExternalProvider("groq", config, { system: "", turns: [{ role: "user", content: "oi" }] }),
    ).rejects.toMatchObject({ kind: "empty_response" });
    expect(sentBodies[0]?.max_completion_tokens).toBeGreaterThan(0);
    expect(sentBodies[0]?.max_tokens).toBeUndefined();
  });

  it("tempo limite cobre também a leitura do corpo da resposta (corpo que trava não bloqueia o chat)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const stream = new ReadableStream({
          start(controller) {
            init.signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")));
          },
        });
        return Promise.resolve(new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } }));
      }),
    );
    const started = Date.now();
    await expect(
      callExternalProvider(
        "groq",
        { apiKey: "gsk_testkey_0123456789abcdef", model: "openai/gpt-oss-120b", baseUrl: PROVIDER_META.groq.defaultBaseUrl },
        { system: "", turns: [{ role: "user", content: "oi" }], timeoutMs: 60 },
      ),
    ).rejects.toMatchObject({ kind: "timeout" });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("resposta externa curta e legítima (ex.: saudação) é aceita sem fallback indevido", async () => {
    const groqUser = await makeUser("prov-groq-short");
    await updateProvider(groqUser.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ choices: [{ message: { content: "Olá!" } }], usage: { total_tokens: 12 } })));
    const result = await processWithEngine({ userId: groqUser.id, message: "Diga olá em português.", provider: "groq" });
    expect(result.provider).toBe("groq");
    expect(result.reply).toBe("Olá!");
    expect(result.fallbackFrom).toBeUndefined();
    expect(result.routing?.attempts).toHaveLength(1);
    expect(result.routing?.attempts[0]).toMatchObject({ provider: "groq", status: "success" });
  });

  it("Gemini que retorna só raciocínio interno aciona fallback local com aviso e tipo de falha", async () => {
    const geminiUser = await makeUser("prov-gemini-empty");
    await updateProvider(geminiUser.id, "gemini", { apiKey: GEMINI_KEY, enabled: true, model: "gemini-2.5-flash" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ candidates: [{ content: { parts: [{ text: "pensando...", thought: true }] }, finishReason: "STOP" }] })),
    );
    const result = await processWithEngine({ userId: geminiUser.id, message: "escreva uma reflexão livre sobre o tempo", provider: "gemini" });
    expect(result.provider).toBe("local");
    expect(result.fallbackFrom).toBe("gemini");
    expect(result.notice).toContain("falhou");
    expect(result.routing?.status).toBe("completed_with_limitations");
    expect(result.routing?.attempts[0]).toMatchObject({ provider: "gemini", status: "failed", errorKind: "empty_response" });
    expect(result.routing?.attempts[1]).toMatchObject({ provider: "local", status: "inadequate" });
  });

  it("teste de conexão usa orçamento de tokens compatível com modelos que raciocinam antes do texto", async () => {
    const budgetUser = await makeUser("prov-budget");
    await updateProvider(budgetUser.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true });
    const bodies: { max_completion_tokens?: number; max_tokens?: number }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)) as { max_completion_tokens?: number; max_tokens?: number });
        return jsonResponse({ choices: [{ message: { content: "OK" } }] });
      }),
    );
    const groqTest = await testProvider(budgetUser.id, "groq");
    expect(groqTest.ok).toBe(true);
    expect(bodies[0]?.max_completion_tokens).toBeGreaterThanOrEqual(256);
    expect((await listProviderStatuses(budgetUser.id)).providers.find((p) => p.id === "groq")?.lastStatus).toBe("ok");
  });

  it("modelo Gemini com prefixo models/ é normalizado no chat, como no teste de conexão", async () => {
    let calledUrl = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calledUrl = String(url);
        return jsonResponse({ candidates: [{ content: { parts: [{ text: "Resposta do Gemini com prefixo." }] } }] });
      }),
    );
    const reply = await callExternalProvider(
      "gemini",
      { apiKey: GEMINI_KEY, model: "models/gemini-2.5-flash", baseUrl: PROVIDER_META.gemini.defaultBaseUrl },
      { system: "", turns: [{ role: "user", content: "oi" }] },
    );
    expect(reply.text).toContain("prefixo");
    expect(calledUrl).toContain("/models/gemini-2.5-flash:generateContent");
    expect(calledUrl).not.toContain("models%2F");
  });

  it("requisição inválida não altera parcialmente o provedor (isDefault exige provedor ativo)", async () => {
    const partial = await makeUser("prov-partial");
    await updateProvider(partial.id, "gemini", { apiKey: GEMINI_KEY, enabled: true });
    await expect(updateProvider(partial.id, "gemini", { enabled: false, isDefault: true })).rejects.toMatchObject({ status: 400 });
    const still = (await listProviderStatuses(partial.id)).providers.find((p) => p.id === "gemini")!;
    expect(still).toMatchObject({ enabled: true, available: true, hasKey: true });
  });
});
