import type { ExecutionOutcome } from "./execution-manager";
import type { TaskAnalysis } from "./types";

export interface EvaluationResult {
  ok: boolean;
  score: number;
  issues: string[];
  fallbackSuggested: boolean;
  checks: {
    completed: boolean;
    error: boolean;
    format: boolean;
    sufficient: boolean;
    consistency: boolean;
    validation: boolean;
  };
}

const LOCAL_FAILURE_PHRASE = /^(não consegui|nao consegui|informe um nome)/i;
const REFUSAL_OR_ERROR_PHRASE = /^(desculpe|sinto muito)[,.]?\s*(mas\s+)?não posso|\b(erro interno|internal server error|traceback \(most recent call last\))\b/i;

function extractJson(text: string): boolean {
  const trimmed = text.trim();
  const candidates: string[] = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  const firstBrace = Math.min(...[trimmed.indexOf("{"), trimmed.indexOf("[")].filter((i) => i >= 0));
  const lastBrace = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
  if (Number.isFinite(firstBrace) && lastBrace > firstBrace) candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed !== null && typeof parsed === "object") return true;
    } catch {
      // tenta o próximo candidato
    }
  }
  return false;
}

function checkFormat(task: TaskAnalysis, outcome: ExecutionOutcome): boolean {
  const reply = outcome.reply.trim();
  switch (task.requestedFormat) {
    case "json":
      return outcome.structured?.kind === "json" || extractJson(reply);
    case "list":
      return (reply.match(/(^|\n)\s*(?:[-*•]|\d+[.)])\s+\S/g) ?? []).length >= 2;
    case "table":
      return /\|.+\|/.test(reply) || /\t/.test(reply) || (reply.match(/(^|\n)[^,\n]+,[^\n]+/g) ?? []).length >= 2;
    case "code":
      return /```/.test(reply) || /(function\s+\w+|def\s+\w+\s*\(|class\s+\w+|=>|SELECT\s+.+FROM|import\s+.+|<\w+[^>]*>)/i.test(reply);
    case "short":
      return reply.length <= 2500;
    default:
      return true;
  }
}

function checkConsistency(task: TaskAnalysis, outcome: ExecutionOutcome): { ok: boolean; issue?: string } {
  const reply = outcome.reply.trim();
  if (REFUSAL_OR_ERROR_PHRASE.test(reply)) return { ok: false, issue: "A resposta contém sinal de recusa ou erro do provedor." };
  const lines = reply.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 15);
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  for (const count of counts.values()) {
    if (count >= 3) return { ok: false, issue: "A resposta contém repetição excessiva de linhas." };
  }
  if (outcome.structured?.kind === "math") {
    const data = outcome.structured.data as { formatted?: string; value?: number };
    if (data?.formatted !== undefined && !reply.includes(String(data.formatted))) {
      return { ok: false, issue: "A resposta matemática não corresponde ao resultado estruturado." };
    }
  }
  if (task.localIntent === "math" && outcome.kind === "external" && !/\d/.test(reply)) {
    return { ok: false, issue: "Solicitação de cálculo sem valor numérico verificável na resposta." };
  }
  return { ok: true };
}

function checkValidation(task: TaskAnalysis, outcome: ExecutionOutcome): { ok: boolean; issue?: string } {
  const reply = outcome.reply.trim();
  if (outcome.kind !== "external") return { ok: true };
  if (task.requiredCapabilities.includes("data_analysis") && task.intentKind === "deterministic_task") {
    if (!/\d/.test(reply) && !/\|/.test(reply)) return { ok: false, issue: "Análise de dados sem números ou estrutura verificável." };
  }
  if (task.requiredCapabilities.includes("math") && !/\d/.test(reply)) {
    return { ok: false, issue: "Tarefa matemática sem evidência numérica." };
  }
  return { ok: true };
}

/** ResponseEvaluator: verifica conclusão, erro, formato, suficiência, coerência e validação. */
export function evaluateResponse(input: { task: TaskAnalysis; outcome: ExecutionOutcome; hasAlternative: boolean }): EvaluationResult {
  const { task, outcome, hasAlternative } = input;
  const reply = (outcome.reply ?? "").trim();
  const issues: string[] = [];
  const error = Boolean(outcome.error);
  const completed = !error && reply.length > 0;
  if (error) issues.push(outcome.error ?? "A execução falhou.");

  const localLimitation = outcome.kind === "local" && outcome.intent === "limitation";
  const failurePhrase = !error && LOCAL_FAILURE_PHRASE.test(reply);

  // Respostas externas curtas e legítimas (ex.: "Olá!", "Brasília.") são válidas.
  // O motor local continua exigindo texto mínimo porque suas respostas são determinísticas.
  const minLength = outcome.kind === "external" ? 1 : task.intentKind === "deterministic_task" && task.localIntent === "math" ? 2 : 12;
  const sufficient = completed && reply.length >= minLength && /[\p{L}\p{N}]/u.test(reply);
  if (!sufficient && !error) issues.push("A resposta está vazia ou curta demais para ser útil.");
  if (localLimitation) issues.push("O motor local declarou limitação para esta solicitação.");
  if (failurePhrase) issues.push("O motor local não concluiu a tarefa e informou o motivo.");

  const formatOk = error || !completed ? false : checkFormat(task, outcome);
  if (!formatOk && completed) issues.push(`O formato solicitado (${task.requestedFormat}) não foi respeitado.`);

  const consistency = error || !completed ? { ok: false, issue: undefined as string | undefined } : checkConsistency(task, outcome);
  if (consistency.issue) issues.push(consistency.issue);

  const validation = error || !completed ? { ok: false, issue: undefined as string | undefined } : checkValidation(task, outcome);
  if (validation.issue) issues.push(validation.issue);

  const ok = completed && sufficient && !localLimitation && !failurePhrase && formatOk && consistency.ok && validation.ok;

  let score = 1;
  if (!completed || error) score = 0;
  else {
    if (!sufficient) score -= 0.45;
    if (localLimitation) score -= 0.55;
    if (failurePhrase) score -= 0.4;
    if (!formatOk) score -= 0.2;
    if (!consistency.ok) score -= 0.2;
    if (!validation.ok) score -= 0.2;
    if (reply.length < 40 && task.intentKind !== "deterministic_task") score -= 0.1;
    score = Math.min(1, Math.max(0, score));
  }

  return {
    ok,
    score,
    issues,
    fallbackSuggested: !ok && hasAlternative,
    checks: {
      completed,
      error,
      format: formatOk,
      sufficient,
      consistency: consistency.ok,
      validation: validation.ok,
    },
  };
}
