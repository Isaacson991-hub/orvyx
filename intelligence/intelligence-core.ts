import { getAgentDefinition } from "@/agents/definitions";
import { runAgent } from "@/agents/runtime";
import { getUserSettings } from "@/lib/settings";
import { badRequest } from "@/lib/validation";
import { executeOnProvider } from "./execution-manager";
import { runWithFallback } from "./fallback-manager";
import { buildMetricsMap } from "./provider-scoring";
import { listProviderDescriptors } from "./provider-registry";
import { CATEGORY_LABELS } from "./provider-capabilities";
import { listProviderMetrics, recordAttempt, recordDecision } from "./routing-analytics";
import { updateProviderHealth } from "@/providers/service";
import { planRouting } from "./smart-router";
import { classifyTask } from "./task-classifier";
import type {
  CandidateScore,
  EngineAgentTrace,
  EngineRequest,
  EngineResult,
  RoutingAttempt,
  RoutingInfo,
  RoutingStatus,
} from "./types";

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function formatAttemptFailure(attempt: RoutingAttempt): string {
  const detail = attempt.error || attempt.reason || "resultado inadequado";
  return `${attempt.providerName}: ${detail}`;
}

async function nucleoTrace(req: EngineRequest, summary: string): Promise<EngineAgentTrace> {
  const result = await runAgent({
    userId: req.userId,
    agentId: "nucleo",
    task: req.message.trim().slice(0, 800),
    source: "chat",
    ip: req.ip,
  });
  const def = getAgentDefinition("nucleo");
  return {
    id: result.agentId,
    name: def?.name ?? "NÚCLEO",
    role: def?.role ?? "",
    status: result.status,
    summary,
    executionId: result.executionId,
  };
}

function candidateReason(scores: CandidateScore[], provider: string): string {
  const found = scores.find((score) => score.provider === provider);
  if (!found) return "";
  return found.reasons.slice(0, 2).join(" ");
}

/**
 * IntelligenceCore: orquestra classificação, contexto, roteamento, execução,
 * avaliação, fallback e registro de métricas/transparência para cada solicitação.
 */
export async function runIntelligence(req: EngineRequest): Promise<EngineResult> {
  const started = Date.now();
  const message = req.message.trim();
  if (!message) throw badRequest("A mensagem não pode ficar vazia.");
  if (message.length > 40_000) throw badRequest("A mensagem excede o limite de 40 mil caracteres. Anexe arquivos grandes como arquivo de projeto.");

  const settings = await getUserSettings(req.userId);
  const memoryEnabled = req.memoryEnabled !== undefined ? req.memoryEnabled : settings.memoryEnabled;
  const task = classifyTask(message, req.history ?? []);

  const descriptors = await listProviderDescriptors(req.userId);
  const metricsRows = await listProviderMetrics(req.userId);
  const metrics = buildMetricsMap(metricsRows, task.category);

  const plan = planRouting({
    task,
    descriptors,
    metrics,
    requestedProvider: req.provider,
    settings,
  });

  const run = await runWithFallback({
    ordered: plan.ordered,
    task,
    maxAttempts: plan.ordered.length,
    isAborted: () => Boolean(req.signal?.aborted),
    execute: (candidate) =>
      executeOnProvider({
        descriptor: candidate.descriptor,
        req: { ...req, memoryEnabled },
        task,
      }),
  });

  const finalOutcome = run.outcome;
  const failedExternal = run.attempts.filter((attempt) => attempt.provider !== "local" && attempt.status !== "success");
  const firstFailedExternal = failedExternal[0];
  const finalScore = plan.scores.find((score) => score.provider === finalOutcome.provider) ?? run.selected;

  let result: EngineResult;
  if (finalOutcome.kind === "local" && finalOutcome.localResult) {
    result = { ...finalOutcome.localResult };
    if (firstFailedExternal && !plan.localOnly) {
      const failureDetail = formatAttemptFailure(firstFailedExternal);
      if (result.intent === "limitation") {
        const notice = `O provedor externo falhou (${failureDetail}). A resposta abaixo é do modo local, não do provedor.`;
        result = {
          ...result,
          reply: `${result.reply}\n\n[Fallback local] ${notice}`,
          notice,
          fallbackFrom: firstFailedExternal.provider,
          limitations: [...(result.limitations ?? []), notice],
        };
      } else {
        const notice = `O provedor externo falhou (${failureDetail}). A resposta foi produzida pelo motor local.`;
        result = {
          ...result,
          notice,
          fallbackFrom: firstFailedExternal.provider,
          limitations: [...(result.limitations ?? []), notice],
        };
      }
    }
  } else {
    const externalNotice = firstFailedExternal
      ? `O provedor ${firstFailedExternal.providerName} não foi usado (${formatAttemptFailure(firstFailedExternal)}). A resposta veio de ${finalOutcome.providerName}.`
      : undefined;
    const evaluationNotice = !run.evaluation.ok
      ? `Avaliação automática: ${run.evaluation.issues.join(" ")}`
      : undefined;
    const notice = externalNotice ?? evaluationNotice;
    const nucleo = finalOutcome.error
      ? undefined
      : await nucleoTrace(
          req,
          `Solicitação classificada como "${CATEGORY_LABELS[task.category]}" e encaminhada pelo NÚCLEO para ${finalOutcome.providerName}.`,
        );
    const reply = finalOutcome.reply || (finalOutcome.error ? `Não foi possível concluir a solicitação: ${finalOutcome.error}` : "Não foi possível concluir a solicitação.");
    const limitations = [...(finalOutcome.limitations ?? [])];
    if (!run.evaluation.ok && run.evaluation.issues.length) limitations.push(`Avaliação automática: ${run.evaluation.issues.join(" ")}`);
    result = {
      provider: finalOutcome.provider,
      model: finalOutcome.model,
      intent: finalOutcome.intent,
      reply,
      agents: nucleo ? [nucleo] : [],
      toolsUsed: [],
      limitations: limitations.length ? limitations : undefined,
      notice,
      fallbackFrom: firstFailedExternal?.provider,
      totalTokens: finalOutcome.totalTokens,
    };
  }

  if (plan.notice) {
    // Preserva o motivo do roteamento (ex.: provedor pedido sem chave) mesmo quando
    // outra tentativa também falha; o usuário vê as duas informações.
    const existing = result.notice;
    const notice = existing && existing !== plan.notice && !existing.includes(plan.notice) ? `${plan.notice} ${existing}` : plan.notice;
    if (result.notice !== notice) {
      result = {
        ...result,
        notice,
        limitations: Array.from(new Set([...(result.limitations ?? []), plan.notice])),
      };
    }
  }

  const knownCosts = run.attempts
    .map((attempt) => attempt.estimatedCostUsd)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const estimatedCostUsd = knownCosts.length ? Number(knownCosts.reduce((sum, value) => sum + value, 0).toFixed(8)) : null;

  let status: RoutingStatus;
  if (finalOutcome.error && !finalOutcome.reply) status = "failed";
  else if (run.evaluation.ok) status = run.attempts.length > 1 && run.attempts.some((attempt) => attempt.status !== "success") ? "completed_with_fallback" : "completed";
  else status = "completed_with_limitations";

  const fallbackChanged = finalOutcome.provider !== plan.selected.provider;
  const reason = fallbackChanged
    ? `Seleção inicial: ${plan.selected.name}. Fallback após falha ou resultado inadequado. ${finalScore.name}: ${candidateReason(plan.scores, finalOutcome.provider)}`.trim()
    : plan.reason;

  const routing: RoutingInfo = {
    strategy: plan.strategy,
    requested: plan.requested,
    selectedProvider: finalOutcome.provider,
    selectedName: finalOutcome.providerName,
    engine: finalOutcome.kind === "local" ? "orvyx-local-v1" : `${finalOutcome.provider}:${finalOutcome.model}`,
    reason,
    status,
    durationMs: Date.now() - started,
    attempts: run.attempts,
    attemptsCount: run.attempts.length,
    estimatedCostUsd,
    category: task.category,
    categoryLabel: CATEGORY_LABELS[task.category],
    complexity: task.complexity,
    taskIntent: task.intentKind,
    requiredCapabilities: task.requiredCapabilities,
    requestedFormat: task.requestedFormat,
    evaluation: { ok: run.evaluation.ok, score: round3(run.evaluation.score), issues: run.evaluation.issues },
    candidates: plan.scores.map((score) => ({
      provider: score.provider,
      name: score.name,
      score: round3(score.score),
      available: score.available,
      coolingDown: score.coolingDown,
      selected: score.provider === finalOutcome.provider,
      reason: score.reasons[0] ?? "",
    })),
    context: finalOutcome.context,
  };

  result = { ...result, routing };

  // Analytics: melhor esforço, nunca derruba a resposta ao usuário.
  try {
    for (const attempt of run.attempts) {
      await recordAttempt({
        userId: req.userId,
        provider: attempt.provider,
        category: task.category,
        success: attempt.status === "success",
        quality: attempt.quality ?? (attempt.status === "success" ? 1 : 0),
        latencyMs: attempt.durationMs,
        tokens: attempt.tokens ?? null,
        costUsd: attempt.estimatedCostUsd ?? 0,
        error: attempt.error ?? attempt.reason ?? null,
      });
      if (attempt.provider !== "local" && attempt.status !== "inadequate") {
        await updateProviderHealth(req.userId, attempt.provider as "gemini" | "groq" | "openrouter", {
          ok: attempt.status === "success",
          error: attempt.status === "success" ? null : attempt.error ?? attempt.reason ?? "Falha ao chamar o provedor.",
          errorKind: attempt.status === "success" ? null : attempt.errorKind ?? null,
        });
      }
    }
    const decisionId = await recordDecision({
      userId: req.userId,
      conversationId: req.conversationId ?? null,
      info: routing,
    });
    routing.decisionId = decisionId;
    result = { ...result, routing: { ...routing, decisionId } };
  } catch (error) {
    console.error("[orvyx:routing:analytics]", error);
  }

  return result;
}
