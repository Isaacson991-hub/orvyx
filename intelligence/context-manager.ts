import { searchMemory } from "@/memory/memory";
import type { ChatTurn } from "@/providers/external";
import { CATEGORY_LABELS, estimateTokens } from "./provider-capabilities";
import type { ProviderCapabilities, TaskAnalysis } from "./types";

export interface SharedContext {
  system: string;
  turns: ChatTurn[];
  summary: string;
  memoryItems: string[];
  estimatedTokens: number;
  redactions: number;
  historyTurns: number;
  truncatedHistory: number;
}

const SECRET_PATTERNS: [RegExp, string][] = [
  [/AIza[0-9A-Za-z_-]{10,}/g, "[REDIGIDO:chave]"],
  [/gsk_[0-9A-Za-z]{10,}/g, "[REDIGIDO:chave]"],
  [/sk-or-[0-9A-Za-z-]{10,}/g, "[REDIGIDO:chave]"],
  [/\bsk-[A-Za-z0-9_-]{16,}\b/g, "[REDIGIDO:chave]"],
  [/(Bearer\s+)[A-Za-z0-9._-]{10,}/gi, "$1[REDIGIDO]"],
  [/((?:password|senha|passwd|secret|token|api[_-]?key)\s*[:=]\s*)([^\s,;]+)/gi, "$1[REDIGIDO]"],
];

/** Remove credenciais e segredos evidentes antes de qualquer envio a serviço externo. */
export function redactSensitiveText(input: string): { text: string; redactions: number } {
  let text = input;
  let redactions = 0;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    const matches = text.match(pattern);
    if (matches?.length) {
      redactions += matches.length;
      text = text.replace(pattern, replacement);
    }
  }
  return { text, redactions };
}

function formatInstruction(task: TaskAnalysis): string {
  switch (task.requestedFormat) {
    case "json":
      return "Formato solicitado pelo usuário: responda somente com JSON válido, sem texto fora do JSON.";
    case "list":
      return "Formato solicitado pelo usuário: responda em tópicos ou lista clara.";
    case "table":
      return "Formato solicitado pelo usuário: responda em tabela (markdown ou texto alinhado).";
    case "code":
      return "Formato solicitado pelo usuário: responda com o código solicitado.";
    case "short":
      return "Formato solicitado pelo usuário: resposta curta e direta.";
    case "long":
      return "Formato solicitado pelo usuário: resposta detalhada e completa.";
    default:
      return "";
  }
}

function capabilityGuidance(task: TaskAnalysis): string {
  const hints: string[] = [];
  if (task.category === "programming") hints.push("Priorize correção técnica, clareza e código funcional.");
  if (task.category === "math_science") hints.push("Priorize precisão, mostre o raciocínio e o resultado de forma verificável.");
  if (task.category === "writing_creativity") hints.push("Priorize coerência, originalidade e qualidade textual.");
  if (task.category === "data_analysis") hints.push("Priorize números, comparações e conclusões apoiadas nos dados fornecidos.");
  if (task.category === "philosophy_reasoning") hints.push("Priorize argumentos claros, premissas explícitas e conclusão coerente.");
  return hints.join(" ");
}

function summarizeTurns(turns: ChatTurn[]): string {
  const selected = turns.slice(-6);
  const parts: string[] = [];
  for (const turn of selected) {
    const clean = turn.content.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    parts.push(`${turn.role === "user" ? "Usuário" : "ORVYX"}: ${clean.slice(0, 140)}${clean.length > 140 ? "…" : ""}`);
  }
  return parts.join(" | ").slice(0, 520);
}

export interface BuildContextInput {
  userId: string;
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
  memoryEnabled: boolean;
  capabilities: ProviderCapabilities;
  task: TaskAnalysis;
}

/**
 * ContextManager: monta o contexto compartilhado, independente do provedor.
 * Controla tokens, resume turnos antigos, recupera memória relevante e redige
 * segredos antes de enviar dados a serviços externos.
 */
export async function buildSharedContext(input: BuildContextInput): Promise<SharedContext> {
  const rawHistory = input.history ?? [];
  const baseHistoryTokens = rawHistory.reduce((sum, turn) => sum + estimateTokens(turn.content), 0);
  const baseMessageTokens = estimateTokens(input.message);

  if (input.capabilities.kind === "local") {
    // O motor local recebe a mensagem original e o histórico direto; nada sai da aplicação.
    return {
      system: "",
      turns: [...rawHistory.map((turn) => ({ role: turn.role, content: turn.content })), { role: "user", content: input.message }],
      summary: "",
      memoryItems: [],
      estimatedTokens: baseHistoryTokens + baseMessageTokens,
      redactions: 0,
      historyTurns: rawHistory.length,
      truncatedHistory: 0,
    };
  }

  let redactions = 0;
  const redactedMessage = redactSensitiveText(input.message);
  redactions += redactedMessage.redactions;
  const redactedHistory: ChatTurn[] = rawHistory.map((turn) => {
    const out = redactSensitiveText(turn.content);
    redactions += out.redactions;
    return { role: turn.role, content: out.text };
  });

  const memoryItems: string[] = [];
  if (input.memoryEnabled) {
    try {
      const memories = await searchMemory(input.userId, input.message, { layer: "long_term", limit: 4 });
      for (const memory of memories.slice(0, 4)) {
        const redacted = redactSensitiveText(memory.content);
        redactions += redacted.redactions;
        memoryItems.push(redacted.text.slice(0, 500));
      }
    } catch {
      // Memória indisponível não deve impedir a resposta.
    }
  }

  const window = input.capabilities.contextWindow ?? 16_384;
  const reserveOutput = input.capabilities.maxOutputTokens ?? 1200;
  const messageTokens = estimateTokens(redactedMessage.text);
  const memoryBudget = 650;
  const historyBudget = Math.max(300, window - reserveOutput - messageTokens - memoryBudget - 450);

  const keptReversed: ChatTurn[] = [];
  const olderReversed: ChatTurn[] = [];
  let usedHistoryTokens = 0;
  for (let i = redactedHistory.length - 1; i >= 0; i--) {
    const turn = redactedHistory[i];
    const tokens = estimateTokens(turn.content);
    if (usedHistoryTokens + tokens <= historyBudget) {
      keptReversed.push(turn);
      usedHistoryTokens += tokens;
    } else {
      olderReversed.push(turn);
    }
  }
  const kept = keptReversed.reverse();
  const older = olderReversed.reverse();
  const summary = older.length ? summarizeTurns(older) : "";

  let memorySection = "";
  if (memoryItems.length) {
    const lines: string[] = [];
    let used = 0;
    for (const item of memoryItems) {
      const tokens = estimateTokens(item);
      if (used + tokens > memoryBudget && lines.length) break;
      lines.push(`- ${item}`);
      used += tokens;
    }
    memorySection = `Memórias de longo prazo do usuário relevantes (use só se fizer sentido, não invente além delas):\n${lines.join("\n")}`;
  }

  const systemLines = [
    "Contexto preparado pela ORVYX para esta execução.",
    `Categoria estimada: ${CATEGORY_LABELS[input.task.category]} (complexidade ${input.task.complexity}; intenção ${input.task.intentKind}).`,
    capabilityGuidance(input.task),
    formatInstruction(input.task),
    memorySection,
    summary ? `Resumo do início da conversa: ${summary}` : "",
    redactions > 0 ? "Parte do conteúdo sensível foi redigida como [REDIGIDO] antes do envio; não tente recuperá-la." : "",
    "Somente o contexto necessário foi incluído; a ORVYX gerencia memória e histórico de forma independente do provedor.",
  ].filter(Boolean);
  // Mantém o system prompt enxuto quando a janela é pequena.
  let system = systemLines.join("\n\n");
  if (estimateTokens(system) > Math.max(800, window - reserveOutput - messageTokens - usedHistoryTokens)) {
    system = systemLines.slice(0, 4).join("\n\n");
  }

  const turns: ChatTurn[] = [...kept, { role: "user", content: redactedMessage.text }];
  const estimatedTokens = estimateTokens(system) + usedHistoryTokens + messageTokens;

  return {
    system,
    turns,
    summary,
    memoryItems,
    estimatedTokens,
    redactions,
    historyTurns: kept.length,
    truncatedHistory: older.length,
  };
}
