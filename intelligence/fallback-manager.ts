import { evaluateResponse, type EvaluationResult } from "./response-evaluator";
import type { ExecutionOutcome } from "./execution-manager";
import type { CandidateScore, RoutingAttempt, TaskAnalysis } from "./types";

export interface FallbackRunResult {
  outcome: ExecutionOutcome;
  evaluation: EvaluationResult;
  attempts: RoutingAttempt[];
  selected: CandidateScore;
  fallbackUsed: boolean;
}

export interface RunWithFallbackInput {
  ordered: CandidateScore[];
  task: TaskAnalysis;
  maxAttempts: number;
  isAborted?: () => boolean;
  execute: (candidate: CandidateScore) => Promise<ExecutionOutcome>;
}

/**
 * FallbackManager: executa as tentativas em ordem, avalia cada resultado e
 * troca de provedor em falha ou resultado inadequado. O número de tentativas é
 * sempre limitado (nunca há loop infinito) e as mensagens não são duplicadas:
 * só o resultado final é persistido pelo chat.
 */
export async function runWithFallback(input: RunWithFallbackInput): Promise<FallbackRunResult> {
  const { ordered, task } = input;
  if (!ordered.length) throw new Error("Nenhum provedor elegível para a solicitação.");
  const maxAttempts = Math.max(1, Math.min(input.maxAttempts, ordered.length));

  const attempts: RoutingAttempt[] = [];
  const tried = new Set<string>();
  let lastOutcome: ExecutionOutcome | null = null;
  let lastEvaluation: EvaluationResult | null = null;
  let selected: CandidateScore = ordered[0];
  let localLimitation: { candidate: CandidateScore; outcome: ExecutionOutcome; evaluation: EvaluationResult } | null = null;

  for (let index = 0; index < ordered.length && attempts.length < maxAttempts; index++) {
    if (input.isAborted?.()) break;
    const candidate = ordered[index];
    if (tried.has(candidate.provider)) continue;
    tried.add(candidate.provider);
    const canContinue = index + 1 < ordered.length && attempts.length + 1 < maxAttempts;
    let outcome: ExecutionOutcome;
    try {
      outcome = await input.execute(candidate);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha inesperada ao executar o provedor.";
      outcome = {
        provider: candidate.provider,
        kind: candidate.descriptor.kind,
        providerName: candidate.name,
        model: candidate.descriptor.model,
        reply: "",
        intent: "limitation",
        agents: [],
        toolsUsed: [],
        estimatedCostUsd: null,
        latencyMs: 0,
        error: message,
        errorKind: "provider_error",
      };
    }
    lastOutcome = outcome;
    selected = candidate;

    if (outcome.error) {
      attempts.push({
        provider: candidate.provider,
        providerName: candidate.name,
        model: outcome.model || candidate.descriptor.model || null,
        status: "failed",
        durationMs: outcome.latencyMs,
        error: outcome.error,
        errorKind: outcome.providerErrorKind ?? outcome.errorKind ?? null,
        reason: outcome.error,
        estimatedCostUsd: outcome.estimatedCostUsd,
        tokens: outcome.totalTokens ?? null,
      });
      lastEvaluation = evaluateResponse({ task, outcome, hasAlternative: false });
      if (outcome.errorKind === "aborted" || input.isAborted?.()) break;
      continue;
    }

    const evaluation = evaluateResponse({ task, outcome, hasAlternative: canContinue });
    lastEvaluation = evaluation;
    attempts.push({
      provider: candidate.provider,
      providerName: candidate.name,
      model: outcome.model || candidate.descriptor.model || null,
      status: evaluation.ok ? "success" : "inadequate",
      durationMs: outcome.latencyMs,
      quality: Number(evaluation.score.toFixed(3)),
      error: evaluation.ok ? null : null,
      reason: evaluation.ok ? null : evaluation.issues.join(" ").slice(0, 300),
      estimatedCostUsd: outcome.estimatedCostUsd,
      tokens: outcome.totalTokens ?? null,
    });

    if (!evaluation.ok && candidate.descriptor.kind === "local" && outcome.localResult?.intent === "limitation") {
      localLimitation = { candidate, outcome, evaluation };
    }

    if (evaluation.ok) break;
    if (!evaluation.fallbackSuggested || !canContinue) break;
  }

  // O motor local é a última rede de segurança: se ele já respondeu com uma limitação honesta
  // e a última tentativa externa terminou em erro, devolve a limitação local em vez do erro bruto.
  if (lastOutcome?.error && lastOutcome.errorKind !== "aborted" && localLimitation) {
    lastOutcome = localLimitation.outcome;
    lastEvaluation = localLimitation.evaluation;
    selected = localLimitation.candidate;
  }

  if (!lastOutcome || !lastEvaluation) {
    // Cancelamento antes da primeira tentativa: devolve um erro explícito, sem simular resposta.
    const fallback = ordered[0];
    lastOutcome = {
      provider: fallback.provider,
      kind: fallback.descriptor.kind,
      providerName: fallback.name,
      model: fallback.descriptor.model,
      reply: "",
      intent: "limitation",
      agents: [],
      toolsUsed: [],
      estimatedCostUsd: null,
      latencyMs: 0,
      error: "Requisição cancelada antes da execução.",
      errorKind: "aborted",
    };
    lastEvaluation = evaluateResponse({ task, outcome: lastOutcome, hasAlternative: false });
  }

  return {
    outcome: lastOutcome,
    evaluation: lastEvaluation,
    attempts,
    selected,
    fallbackUsed: attempts.length > 1 && attempts.some((attempt) => attempt.status !== "success"),
  };
}
