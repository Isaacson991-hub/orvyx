import { runAgent, type AgentRunResult } from "@/agents/runtime";
import { getAgentDefinition } from "@/agents/definitions";
import { formatNumber } from "@/core/math";
import { analyzeCsv } from "@/core/csv";
import { createThread, THREAD_STATUS_LABELS, type IntentionThread } from "@/threads/threads";
import { searchMemory, LAYER_LABELS } from "@/memory/memory";
import { LIST } from "@/core/capabilities";
import { generateWithExternal, resolveProvider, type ExternalProviderId } from "@/providers/service";
import { ProviderRequestError } from "@/providers/external";
import { deriveProjectName } from "@/core/planner";
import { listProviderStatuses } from "@/providers/service";
import { badRequest } from "@/lib/validation";
import { parseJsonField } from "@/lib/api";

export type EngineIntent =
  | "math"
  | "csv"
  | "json"
  | "code"
  | "document"
  | "thread"
  | "memory_save"
  | "memory_search"
  | "project_create"
  | "project_list"
  | "provider_status"
  | "help"
  | "smalltalk"
  | "conversation"
  | "limitation";

export interface EngineAgentTrace {
  id: string;
  name: string;
  role: string;
  status: string;
  summary: string;
  executionId?: string;
}

export interface EngineStructured {
  kind: string;
  data: unknown;
}

export interface EngineRequest {
  userId: string;
  message: string;
  conversationId?: string | null;
  provider?: string | null;
  memoryEnabled?: boolean;
  history?: { role: "user" | "assistant"; content: string }[];
  signal?: AbortSignal;
  ip?: string;
}

export interface EngineResult {
  provider: "local" | ExternalProviderId;
  model: string;
  intent: EngineIntent;
  reply: string;
  structured?: EngineStructured;
  agents: EngineAgentTrace[];
  toolsUsed: string[];
  threadId?: string;
  conversationId?: string | null;
  limitations?: string[];
  notice?: string;
  fallbackFrom?: string;
  totalTokens?: number;
}

interface Block {
  lang: string;
  content: string;
}

const FENCED_RE = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g;
const CODE_LANGS = new Set(["js", "javascript", "ts", "typescript", "tsx", "jsx", "py", "python", "java", "go", "rust", "rs", "c", "cpp", "cs", "php", "rb", "ruby", "sql", "sh", "bash", "html", "css", "jsonc", "yaml", "yml"]);
const DOC_LANGS = new Set(["md", "markdown", "text", "txt", "doc", "documento", "rtf"]);

function extractBlocks(message: string): { blocks: Block[]; without: string } {
  const blocks: Block[] = [];
  let match: RegExpExecArray | null;
  FENCED_RE.lastIndex = 0;
  while ((match = FENCED_RE.exec(message))) {
    blocks.push({ lang: (match[1] || "").toLowerCase(), content: match[2].replace(/\s+$/, "") });
  }
  const without = message.replace(FENCED_RE, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { blocks, without };
}

function looksLikeCsv(text: string): boolean {
  const lines = text.trim().split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2 || text.includes("{") || text.includes("}")) return false;
  const first = lines[0];
  const delimiter = [",", ";", "\t", "|"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  if (first.split(delimiter).length < 2) return false;
  return lines.slice(0, 8).every((line) => line.split(delimiter).length >= 2);
}

function looksLikeCode(text: string): boolean {
  return /(function\s+\w+|=>\s*[{(]|const\s+\w+\s*=|let\s+\w+\s*=|def\s+\w+\s*\(|class\s+\w+|import\s+.+from\s+|#include\s*<|SELECT\s+.+FROM\s+|console\.log\()/i.test(text);
}

function unfencedCsv(message: string): string | null {
  if (!/\b(csv|planilha|tabela|dados tabulares)\b/i.test(message)) return null;
  const lines = message.split(/\r?\n/);
  let best: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const first = lines[i];
    if (!/[,;\t|]/.test(first) || /^[A-Za-zÀ-ÿ ]+[,;]\s/.test(first)) continue;
    const delimiter = [",", ";", "\t", "|"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    if (first.split(delimiter).length < 2) continue;
    const block: string[] = [first];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j].trim();
      if (!line) continue;
      if (line.split(delimiter).length < 2) break;
      block.push(line);
    }
    if (block.length >= 2 && block.length > best.length) best = block;
    i += Math.max(0, block.length - 1);
  }
  return best.length >= 2 ? best.join("\n") : null;
}

function extractJson(blocks: Block[], message: string): string | null {
  const fenced = blocks.find((b) => b.lang === "json");
  if (fenced) return fenced.content;
  const trimmed = message.trim();
  const tryParse = (text: string): string | null => {
    try {
      const value = JSON.parse(text);
      return value !== null && typeof value === "object" ? text : null;
    } catch {
      return null;
    }
  };
  if (/^[\[{]/.test(trimmed)) {
    const direct = tryParse(trimmed);
    if (direct) return direct;
  }
  if (/\bjson\b/i.test(message)) {
    const start = trimmed.search(/[\[{]/);
    const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
    if (start >= 0 && end > start) return tryParse(trimmed.slice(start, end + 1));
  }
  return null;
}

function extractCsv(blocks: Block[], message: string): string | null {
  for (const block of blocks) {
    if (block.lang === "csv" || block.lang === "tsv") return block.content;
    if (block.lang === "" && looksLikeCsv(block.content) && /\b(csv|planilha|tabela|dados|analis)/i.test(message)) return block.content;
  }
  return unfencedCsv(message);
}

function extractCode(blocks: Block[], message: string): { code: string; language?: string } | null {
  const block = blocks.find((b) => CODE_LANGS.has(b.lang) || b.lang === "prism" || b.lang === "source");
  if (block) return { code: block.content, language: block.lang === "prism" || block.lang === "source" ? undefined : block.lang };
  const plain = blocks.find((b) => b.lang === "" && looksLikeCode(b.content) && !looksLikeCsv(b.content));
  if (plain) return { code: plain.content };
  return null;
}

function extractDocumentText(blocks: Block[], messageWithoutBlocks: string): string | null {
  for (const block of blocks) {
    if (DOC_LANGS.has(block.lang) || (block.lang === "" && !looksLikeCsv(block.content) && !looksLikeCode(block.content))) return block.content;
  }
  if (/\b(organiz(?:e|ar)|estrutur(?:e|ar)|documento|texto|tópicos|topicos|roteiro|artigo)\b/i.test(messageWithoutBlocks)) {
    const parts = messageWithoutBlocks.split(/\n\s*\n/);
    if (parts.length > 1) {
      const body = parts.slice(1).join("\n\n").trim();
      if (body.length >= 60) return body;
    }
    const newline = messageWithoutBlocks.indexOf("\n");
    if (newline > 0) {
      const body = messageWithoutBlocks.slice(newline + 1).trim();
      if (body.length >= 60) return body;
    }
  }
  return null;
}

function normalizeMath(expression: string): string {
  let text = expression.trim().replace(/[?=]+\s*$/, "").trim();
  const replacements: [RegExp, string][] = [
    [/\braiz quadrada de\b/gi, "sqrt"],
    [/\belevado a\b/gi, "^"],
    [/\bmultiplicado por\b/gi, "*"],
    [/\bdividido por\b/gi, "/"],
    [/\bmais\b/gi, "+"],
    [/\bmenos\b/gi, "-"],
    [/\bvezes\b/gi, "*"],
  ];
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
  text = text.replace(/\bde\s+(?=sqrt)/gi, "");
  if (!/[a-zA-Z]/.test(text)) text = text.replace(/(\d),(\d)/g, "$1.$2");
  return text.trim();
}

function extractMath(message: string): string | null {
  const raw = message.replace(/\s+/g, " ").trim();
  if (raw.length > 320) return null;
  const prefixed = raw.match(/^(?:calcule|calcular|quanto\s+(?:é|e)|qual\s+(?:é|e)\s+o\s+resultado\s+de|resultado\s+de|math)\s*[:\-]?\s*(.+)$/i);
  let candidate: string | null = prefixed ? normalizeMath(prefixed[1]) : null;
  if (!candidate) {
    const normalized = normalizeMath(raw);
    if (/^[0-9+\-*/%^().,\sA-Za-z]+$/.test(normalized) && /\d/.test(normalized) && /[+\-*/%^]|sqrt|abs|round|floor|ceil|sin|cos|tan|log|ln|min|max|pow|exp|cbrt|pi|tau/i.test(normalized)) {
      candidate = normalized;
    }
  }
  if (!candidate) return null;
  if (!/\d/.test(candidate) || !/^[0-9+\-*/%^().,\sA-Za-z]+$/.test(candidate)) return null;
  const identifiers = candidate.match(/[A-Za-z_]+/g) ?? [];
  const allowed = new Set(["sqrt", "cbrt", "abs", "sin", "cos", "tan", "log", "log10", "log2", "ln", "exp", "floor", "ceil", "round", "pow", "min", "max", "pi", "e", "tau"]);
  if (identifiers.some((id) => !allowed.has(id.toLowerCase()))) return null;
  return candidate;
}

function parseThreadIntent(message: string): string {
  return (
    message
      .replace(/^(?:por favor[, ]+)?(?:crie|criar|monte|montar|gere|gerar)\s+(?:um\s+)?plano\s+(?:de\s+(?:execução|acao|ação)\s+)?(?:para|de|sobre)\s+/i, "")
      .replace(/^(?:por favor[, ]+)?(?:planeje|planejar|orquestre|orquestrar)\s+/i, "")
      .replace(/^fio de intenção\s*[:\-]?\s*/i, "")
      .trim() || message.trim()
  );
}

function isPlanningRequest(text: string): boolean {
  return /\b(planej(?:e|ar)|planejamento|plano de (?:execução|acao|ação)|crie um plano|monte um plano|fio de intenção|orquestr(?:e|ar)|fluxo completo)\b/i.test(text);
}

interface DelegationOutcome {
  trace: EngineAgentTrace;
  result: AgentRunResult;
  toolsUsed: string[];
}

function traceOf(result: AgentRunResult, overrideSummary?: string): EngineAgentTrace {
  const def = getAgentDefinition(result.agentId);
  return {
    id: result.agentId,
    name: def?.name ?? result.agentId.toUpperCase(),
    role: def?.role ?? "",
    status: result.status,
    summary: overrideSummary ?? result.summary,
    executionId: result.executionId,
  };
}

function mapThreadAgents(thread: IntentionThread): { traces: EngineAgentTrace[]; toolsUsed: string[] } {
  const traces: EngineAgentTrace[] = [];
  const tools = new Set<string>();
  for (const step of thread.steps ?? []) {
    traces.push({
      id: step.agentId,
      name: step.agentName,
      role: getAgentDefinition(step.agentId)?.role ?? "",
      status: step.status === "completed" ? "completed" : step.status === "failed" ? "failed" : step.status,
      summary: step.result?.summary ?? step.error ?? (step.status === "pending" ? "Aguardando execução." : "Etapa sem resultado."),
      executionId: step.result?.agentExecutionId,
    });
    for (const tool of step.result?.toolsUsed ?? []) tools.add(tool);
  }
  return { traces, toolsUsed: Array.from(tools) };
}

function threadReply(thread: IntentionThread): string {
  const total = thread.totalSteps;
  const done = thread.completedSteps;
  if (thread.status === "awaiting_approval") {
    const pendingSensitive = (thread.steps ?? []).find((s) => s.status === "pending" && s.requiresApproval && !s.approvedAt);
    return `Criei o fio de intenção "${thread.title}" e executei ${done} de ${total} etapa(s). A próxima etapa${pendingSensitive ? ` — "${pendingSensitive.title}" —` : ""} é uma operação sensível e exige aprovação humana. Abra Fios de Intenção para revisar e aprovar. Nada além das etapas concluídas foi executado.`;
  }
  if (thread.status === "completed") {
    const last = (thread.steps ?? []).filter((s) => s.status === "completed").pop();
    return `Fio de intenção "${thread.title}" concluído: ${done} de ${total} etapa(s) executada(s) com resultado registrado.${last ? `\n\nResultado final: ${last.result?.summary ?? ""}` : ""}`;
  }
  if (thread.status === "failed") {
    const failed = (thread.steps ?? []).find((s) => s.status === "failed");
    return `O fio "${thread.title}" falhou na etapa "${failed?.title ?? "desconhecida"}": ${failed?.error ?? "erro não detalhado"}. As etapas concluídas foram preservadas. Abra o fio para revisar e retomar.`;
  }
  if (thread.status === "cancelled") return `O fio "${thread.title}" está cancelado.`;
  return `Fio de intenção "${thread.title}" criado com ${total} etapa(s); ${done} concluída(s). Estado atual: ${THREAD_STATUS_LABELS[thread.status]}.`;
}

function csvReply(analysis: ReturnType<typeof analyzeCsv>["analysis"]): string {
  const lines: string[] = [];
  for (const col of analysis.columns) {
    if (col.type === "number" && col.stats) {
      lines.push(`• ${col.name} (numérica): soma ${formatNumber(col.stats.sum)}, média ${formatNumber(col.stats.mean)}, mín ${formatNumber(col.stats.min)}, máx ${formatNumber(col.stats.max)}`);
    } else if (col.type === "date") {
      lines.push(`• ${col.name} (data): ${col.unique} valor(es) único(s), ${col.missing} vazio(s)`);
    } else if (col.type === "text") {
      const top = (col.topValues ?? [])[0];
      lines.push(`• ${col.name} (texto): ${col.unique} valor(es) único(s)${top ? `, mais frequente "${top.value}" (${top.count}x)` : ""}`);
    } else {
      lines.push(`• ${col.name}: coluna vazia`);
    }
  }
  return lines.join("\n");
}

const LIMITATION_REPLY = `O motor local não interpretou esta mensagem como uma tarefa determinística que ele executa — e ele não gera texto livre como um modelo de linguagem. Nada foi executado.

Posso executar agora, de forma real:
• Matemática: "calcule (12 + 8) * 3 / 4"
• CSV: cole um CSV (ou bloco \`\`\`csv) e peça a análise
• JSON e código: "analise este código" com bloco de código
• Memória: "lembre que ..." e "o que você lembra sobre ..."
• Projetos: "criar projeto Minha Ideia" e "listar projetos"
• Fios de Intenção: "crie um plano para criar um projeto de ..."
• Documentos: "organize este documento" + texto

Para conversa aberta, configure um provedor externo em Provedores. O modo local continua funcionando sem ele.`;

async function localReplyForConversation(req: EngineRequest, intent: "conversation" | "limitation" = "limitation"): Promise<string> {
  void intent;
  const lower = req.message.toLowerCase();
  if (/\b(obrigad[oa]|valeu|thanks)\b/.test(lower)) return "Disponha. Se quiser executar uma tarefa real, posso calcular, analisar dados, revisar código, organizar memória ou planejar um fio de intenção.";
  return LIMITATION_REPLY;
}

export async function processWithEngine(req: EngineRequest): Promise<EngineResult> {
  const message = req.message.trim();
  if (!message) throw badRequest("A mensagem não pode ficar vazia.");
  if (message.length > 40_000) throw badRequest("A mensagem excede o limite de 40 mil caracteres. Anexe arquivos grandes como arquivo de projeto.");
  const userId = req.userId;
  const ip = req.ip;
  const memoryEnabled = req.memoryEnabled !== false;
  const { blocks, without } = extractBlocks(message);
  const lower = without.toLowerCase();

  const csv = extractCsv(blocks, message);
  const jsonText = csv ? null : extractJson(blocks, message);
  const code = csv || jsonText ? null : extractCode(blocks, message);
  const docText = csv || jsonText || code ? null : extractDocumentText(blocks, without);

  const agents: EngineAgentTrace[] = [];
  const toolsUsed = new Set<string>();

  const nucleoResult = await runAgent({ userId, agentId: "nucleo", task: message.slice(0, 800), source: "chat", ip });
  agents.push(traceOf(nucleoResult));

  const finalize = (
    intent: EngineIntent,
    reply: string,
    extra: Partial<EngineResult> = {},
  ): EngineResult => {
    if (agents.length) {
      agents[0] = { ...agents[0], summary: `Solicitação classificada como "${intent}" e encaminhada pelo NÚCLEO.` };
    }
    return {
      provider: "local",
      model: "orvyx-local-v1",
      intent,
      reply,
      agents,
      toolsUsed: Array.from(toolsUsed),
      ...extra,
    };
  };

  const delegate = async (
    agentId: string,
    task: string,
    toolInvocation?: { toolId: string; input: Record<string, unknown> },
    objective?: string,
  ): Promise<DelegationOutcome> => {
    const result = await runAgent({ userId, agentId, task, objective, toolInvocation, source: "chat", ip });
    agents.push(traceOf(result));
    for (const tool of result.toolsUsed) toolsUsed.add(tool);
    return { trace: agents[agents.length - 1], result, toolsUsed: result.toolsUsed };
  };

  // 1. Fios de Intenção: planejamento explícito (inclusive com dados/código/documento).
  if (isPlanningRequest(without) && (without.length >= 6 || csv || code || docText)) {
    const objective = parseThreadIntent(without).slice(0, 2500) || "Executar a solicitação planejada.";
    let title: string | undefined;
    if (csv) title = "Análise de dados CSV";
    else if (code) title = "Revisão de código";
    else if (docText) title = "Organização de documento";
    const thread = await createThread(userId, {
      objective: csv ? (/\b(csv|planilha|dados|tabela|analis)/i.test(objective) ? objective : `Analisar os dados CSV fornecidos. ${objective}`) : objective,
      title,
      conversationId: req.conversationId ?? null,
      csv: csv ?? undefined,
      code: code?.code,
      text: docText ?? undefined,
      ip: ip ?? null,
      source: "chat",
    });
    const mapped = mapThreadAgents(thread);
    for (const trace of mapped.traces) agents.push(trace);
    for (const tool of mapped.toolsUsed) toolsUsed.add(tool);
    return finalize("thread", threadReply(thread), {
      threadId: thread.id,
      structured: { kind: "thread", data: thread },
      limitations: ["Fios de Intenção executam etapas reais e param em operações sensíveis até que você aprove."],
    });
  }

  // 2. Dados estruturados: JSON e CSV.
  if (jsonText) {
    const out = await delegate("analista", "Validar e descrever a estrutura do JSON fornecido.", { toolId: "data.json", input: { json: jsonText } }, "Análise de JSON");
    if (out.result.status !== "completed") return finalize("json", `Não consegui analisar o JSON: ${out.result.error ?? out.result.summary}`);
    return finalize("json", `${out.result.summary}\n\n${out.result.limitations?.length ? `Limitações: ${out.result.limitations.join(" ")}` : ""}`.trim(), {
      structured: { kind: "json", data: out.result.data },
    });
  }

  if (csv) {
    const out = await delegate("analista", "Analisar o CSV fornecido: colunas, tipos, estatísticas descritivas e qualidade dos dados.", { toolId: "data.csv", input: { csv } }, "Análise de CSV");
    if (out.result.status !== "completed") return finalize("csv", `Não consegui analisar o CSV: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as ReturnType<typeof analyzeCsv>["analysis"];
    return finalize("csv", `${out.result.summary}\n\n${csvReply(data)}`, {
      structured: { kind: "csv", data },
      limitations: out.result.limitations,
    });
  }

  // 3. Código.
  if (code) {
    const out = await delegate("critico", "Executar análise estática do código fornecido e apontar riscos.", { toolId: "code.static_analysis", input: { code: code.code, ...(code.language ? { language: code.language } : {}) } }, "Revisão de código");
    if (out.result.status !== "completed") return finalize("code", `Não consegui analisar o código: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { findings?: { severity: string; line: number; message: string }[]; verdict?: string; limits?: string[] };
    const findings = data.findings ?? [];
    const top = findings.slice(0, 6).map((f) => `• Linha ${f.line} [${f.severity}]: ${f.message}`);
    const body = findings.length ? `${top.join("\n")}${findings.length > 6 ? `\n• … e mais ${findings.length - 6} achado(s).` : ""}` : "Nenhum sinal de risco foi encontrado pelas regras estáticas.";
    return finalize("code", `${out.result.summary}\n\n${body}\n\nA revisão é estática e heurística; não executa o código nem substitui testes.`, {
      structured: { kind: "code", data: out.result.data },
      limitations: out.result.limitations,
    });
  }

  // 4. Documento.
  if (docText) {
    const titleMatch = without.split(/\n/)[0].match(/(?:título|titulo)\s*[:\-]\s*(.{2,80})/i);
    const out = await delegate("criador", "Organizar o documento fornecido: títulos, tópicos, frases-chave e extensão.", { toolId: "document.organize", input: { text: docText, ...(titleMatch ? { title: titleMatch[1].trim() } : {}) } }, "Organização de documento");
    if (out.result.status !== "completed") return finalize("document", `Não consegui organizar o documento: ${out.result.error ?? out.result.summary}`);
    const doc = out.result.data as { title: string; keySentences?: string[]; headings?: string[] };
    const highlights = (doc.keySentences ?? []).slice(0, 3).map((s, i) => `${i + 1}. ${s}`);
    const headingList = doc.headings?.length ? `\nTítulos encontrados: ${doc.headings.slice(0, 8).join(" · ")}` : "";
    return finalize("document", `${out.result.summary}${headingList}\n\nFrases mais recorrentes:\n${highlights.join("\n") || "Não há frases suficientes para destacar."}\n\n${out.result.limitations?.join(" ") ?? ""}`.trim(), {
      structured: { kind: "document", data: out.result.data },
      limitations: out.result.limitations,
    });
  }

  // 5. Matemática.
  const mathExpression = extractMath(without);
  if (mathExpression) {
    const out = await delegate("analista", `Calcular a expressão matemática: ${mathExpression}`, { toolId: "math.evaluate", input: { expression: mathExpression } }, "Cálculo matemático");
    if (out.result.status !== "completed") {
      return finalize("math", `Não consegui calcular "${mathExpression}". O motor matemático aceita + - * / % ^, parênteses e funções como sqrt, round, min, max, log e sin. Detalhe: ${out.result.error ?? "expressão inválida"}.`);
    }
    const data = out.result.data as { expression: string; value: number; formatted: string };
    return finalize("math", `${data.expression} = ${data.formatted}`, { structured: { kind: "math", data } });
  }

  // 6. Memória: salvar.
  const rememberMatch = without.match(/^(?:por favor[, ]+)?(?:lembre(?:-se)?(?:\s+que)?|lembre|memorize|guarde(?:\s+na\s+memória)?(?:\s+que)?|anote(?:\s+que)?|salve(?:\s+na\s+memória)?(?:\s+que)?)\s*[:\-]?\s+(.{3,})$/i);
  if (rememberMatch && !/\b(criar|crie)\s+projeto\b/i.test(without)) {
    const content = rememberMatch[1].trim().replace(/\s+/g, " ").slice(0, 20_000);
    const out = await delegate("curador", "Guardar informação importante na memória de longo prazo.", { toolId: "memory.save", input: { layer: "long_term", kind: "note", content, importance: 4, source: "chat" } }, "Salvar memória");
    if (out.result.status !== "completed") return finalize("memory_save", `Não consegui salvar na memória: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { id: string; deduplicated?: boolean };
    return finalize("memory_save", `${out.result.summary}\n\nVou considerar isto em consultas futuras à memória de longo prazo.`, {
      structured: { kind: "memory_saved", data: { ...data, content } },
    });
  }

  // 7. Memória: consultar.
  const memoryMatch = without.match(/^(?:o que você (?:lembra|sabe|guarda)(?:\s+sobre|\s+de|\s+a respeito de)?|o que lembra(?: sobre| de)?|consult(?:e|ar)\s+(?:a\s+)?memória(?:\s+sobre|\s+de)?|busque na memória(?:\s+sobre|\s+por)?|procure na memória(?:\s+sobre|\s+por)?|minhas memórias(?:\s+sobre|\s+de)?)\s*[:\-]?\s*(.*)$/i);
  if (memoryMatch) {
    const query = memoryMatch[1].trim() || "todas";
    const out = await delegate("curador", "Recuperar memórias relevantes para a consulta.", { toolId: "memory.search", input: { query: query === "todas" ? "" : query, layer: "all", limit: 6 } }, "Consulta à memória");
    if (out.result.status !== "completed") return finalize("memory_search", `Não consegui consultar a memória: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { results: { layer: string; content: string; importance: number; updatedAt: string; score?: number }[] };
    const list = data.results.map((r, i) => `${i + 1}. [${LAYER_LABELS[r.layer as keyof typeof LAYER_LABELS] ?? r.layer}] ${r.content.slice(0, 280)}${r.content.length > 280 ? "…" : ""}`).join("\n");
    const reply = data.results.length
      ? `Encontrei ${data.results.length} memória(s) para "${query === "todas" ? "todas" : query}":\n\n${list}`
      : `Não encontrei memórias para "${query}". Você pode criar uma com "lembre que ...".`;
    return finalize("memory_search", reply, { structured: { kind: "memory_search", data: { query, results: data.results } }, limitations: out.result.limitations });
  }

  // 8. Projetos: listar.
  if (/^(?:listar?|mostrar?|ver|quais(?: são)?)\s+(?:os\s+)?(?:meus\s+)?projetos\b|^meus projetos\b/i.test(without)) {
    const out = await delegate("construtor", "Listar os projetos do usuário.", { toolId: "project.list", input: { status: "all" } }, "Listar projetos");
    if (out.result.status !== "completed") return finalize("project_list", `Não consegui listar os projetos: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { count: number; projects: { id: string; name: string; description: string; status: string }[] };
    const reply = data.count
      ? `${data.count} projeto(s) no workspace:\n\n${data.projects.map((p, i) => `${i + 1}. ${p.name} — ${p.status === "archived" ? "arquivado" : "ativo"}${p.description ? `\n   ${p.description.slice(0, 140)}` : ""}`).join("\n")}`
      : "Você ainda não tem projetos. Crie um com \"criar projeto Minha Ideia\" ou pela página Projetos.";
    return finalize("project_list", reply, { structured: { kind: "projects", data } });
  }

  // 9. Projetos: criar diretamente.
  if (/^(?:criar|crie|abrir|abra|novo|nova|registrar|registre|adicionar|adicione)\s+(?:um\s+|o\s+)?projeto\b/i.test(without) || /^novo projeto[:\s]/i.test(without)) {
    const name = deriveProjectName(without);
    if (name.length < 2) return finalize("limitation", "Informe um nome para o projeto. Exemplo: criar projeto Controle Financeiro.");
    const descriptionSource = without.split(/\s[—|]\s|\bque\b|\bcom objetivo de\b/i).slice(1).join(" ").trim();
    const description = (descriptionSource || `Projeto criado via chat: ${without}`).slice(0, 2000);
    const out = await delegate("construtor", `Criar o projeto "${name}" no workspace.`, { toolId: "project.create", input: { name: name.slice(0, 80), description } }, "Criar projeto");
    if (out.result.status !== "completed") return finalize("project_create", `Não consegui criar o projeto: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { projectId: string; name: string; status: string };
    return finalize("project_create", `${out.result.summary}\n\nAbra Projetos para adicionar arquivos e acompanhar o histórico. Para gerar um blueprint técnico antes de criar, peça: "crie um plano para criar um projeto ${data.name}".`, {
      structured: { kind: "project", data },
    });
  }

  // 10. Provedores.
  if (/^(?:status|estado)\s+(?:dos|do)\s+(?:provedores|motor)\b|^quais provedores\b|^provedores (?:ativos|configurados)\b/i.test(without)) {
    const out = await delegate("executor", "Consultar o estado dos provedores configurados.", { toolId: "integration.provider_status", input: {} }, "Estado dos provedores");
    if (out.result.status !== "completed") return finalize("provider_status", `Não consegui consultar os provedores: ${out.result.error ?? out.result.summary}`);
    const data = out.result.data as { local: { available: boolean }; providers: { provider: string; enabled: boolean; model: string; lastStatus: string | null }[] };
    const lines = data.providers.length
      ? data.providers.map((p) => `• ${p.provider}: ${p.enabled ? "ativo" : "inativo"}, modelo ${p.model}, último teste: ${p.lastStatus ?? "não testado"}`).join("\n")
      : "Nenhum provedor externo configurado.";
    return finalize("provider_status", `Motor local: disponível (sem chave).\n${lines}\n\nO modo local funciona sem qualquer provedor externo.`, {
      structured: { kind: "providers", data: await listProviderStatuses(userId) },
    });
  }

  // 11. Ajuda e identidade.
  if (/^(oi|olá|ola|hello|hi|hey|bom dia|boa tarde|boa noite|e a[ií])\b[\s!.,?]*$/i.test(without)) {
    return finalize("smalltalk", "Olá. Sou a ORVYX, uma plataforma de inteligência autônoma com motor local determinístico. Posso calcular, analisar CSV e JSON, revisar código, organizar memória, gerenciar projetos e planejar Fios de Intenção. Diga o que você precisa — ou escreva \"ajuda\" para ver exemplos.");
  }
  if (/^(ajuda|help|capacidades|o que você faz|o que voce faz|o que é a orvyx|o que e a orvyx|quem é você|quem e voce)\b/i.test(without)) {
    const capabilities = LIST.map((c) => `• ${c.title}: ${c.example}`).join("\n");
    return finalize("help", `ORVYX — Autonomous Intelligence Platform. O motor local é determinístico: ele executa operações reais e não finge ser um modelo de linguagem.\n\n${capabilities}\n\nO que ele não faz sozinho: conversa aberta, geração livre de texto e acesso à internet. Para isso, configure opcionalmente Gemini, Groq ou OpenRouter em Provedores.`, {
      structured: { kind: "capabilities", data: { items: LIST } },
    });
  }

  // 12. Conversa geral: provedor externo opcional, com fallback local honesto.
  const resolved = await resolveProvider(userId, req.provider);
  if (resolved.provider !== "local") {
    try {
      let memoryContext = "";
      if (memoryEnabled) {
        const memories = await searchMemory(userId, message, { layer: "long_term", limit: 4 });
        if (memories.length) memoryContext = `Memórias de longo prazo do usuário que podem ser úteis (use só se fizer sentido, não invente além delas):\n${memories.map((m) => `- ${m.content.slice(0, 500)}`).join("\n")}`;
      }
      const turns = [
        ...(req.history ?? []).slice(-10).map((turn) => ({ role: turn.role, content: turn.content })),
        { role: "user" as const, content: message },
      ];
      const external = await generateWithExternal(userId, resolved.provider, {
        system: memoryContext,
        turns,
        signal: req.signal,
      });
      return { provider: resolved.provider, model: external.model, intent: "conversation", reply: external.text, agents, toolsUsed: [], totalTokens: external.totalTokens };
    } catch (error) {
      const notice =
        error instanceof ProviderRequestError
          ? `O provedor externo falhou (${error.message}). A resposta abaixo é do modo local, não do provedor.`
          : "O provedor externo falhou por um erro inesperado. A resposta abaixo é do modo local, não do provedor.";
      const reply = `${await localReplyForConversation(req)}\n\n[Fallback local] ${notice}`;
      return finalize("limitation", reply, { notice, fallbackFrom: resolved.provider, limitations: [notice] });
    }
  }

  // Provedor externo explicitamente pedido, mas não configurado: o resolvedor já caiu para o local.
  const localText = await localReplyForConversation(req);
  const notice = req.provider && req.provider !== "auto" && req.provider !== "local" && resolved.provider === "local" ? resolved.reason : undefined;
  return finalize("limitation", localText, notice ? { notice, limitations: [notice] } : {});
}

/** Rebuilds assistant metadata from a stored message row. */
export function parseMessageMetadata(raw: string | null | undefined): Record<string, unknown> {
  return parseJsonField<Record<string, unknown>>(raw, {});
}
