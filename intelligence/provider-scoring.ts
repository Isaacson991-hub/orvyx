import { CATEGORY_LABELS, formatCostUsd } from "./provider-capabilities";
import { isCoolingDown } from "./routing-analytics";
import type { CandidateScore, EngineIntent, ProviderDescriptor, ProviderMetricSnapshot, TaskAnalysis } from "./types";

export type ProviderMetricsMap = Map<string, { overall?: ProviderMetricSnapshot; category?: ProviderMetricSnapshot }>;

export function buildMetricsMap(metrics: ProviderMetricSnapshot[], category: string): ProviderMetricsMap {
  const map: ProviderMetricsMap = new Map();
  for (const metric of metrics) {
    const entry = map.get(metric.provider) ?? {};
    if (metric.category === "*") entry.overall = metric;
    else if (metric.category === category) entry.category = metric;
    map.set(metric.provider, entry);
  }
  return map;
}

interface Weights {
  capability: number;
  taskPerformance: number;
  quality: number;
  reliability: number;
  latency: number;
  cost: number;
  context: number;
  availability: number;
}

const BASE_WEIGHTS: Record<TaskAnalysis["category"], Weights> = {
  programming: { capability: 0.3, taskPerformance: 0.12, quality: 0.14, reliability: 0.13, latency: 0.06, cost: 0.05, context: 0.1, availability: 0.1 },
  math_science: { capability: 0.38, taskPerformance: 0.1, quality: 0.1, reliability: 0.16, latency: 0.05, cost: 0.04, context: 0.07, availability: 0.1 },
  philosophy_reasoning: { capability: 0.3, taskPerformance: 0.1, quality: 0.18, reliability: 0.09, latency: 0.08, cost: 0.07, context: 0.08, availability: 0.1 },
  writing_creativity: { capability: 0.28, taskPerformance: 0.12, quality: 0.2, reliability: 0.08, latency: 0.07, cost: 0.07, context: 0.08, availability: 0.1 },
  document_analysis: { capability: 0.34, taskPerformance: 0.13, quality: 0.14, reliability: 0.11, latency: 0.05, cost: 0.04, context: 0.09, availability: 0.1 },
  research_explanation: { capability: 0.3, taskPerformance: 0.11, quality: 0.18, reliability: 0.09, latency: 0.08, cost: 0.06, context: 0.08, availability: 0.1 },
  planning_productivity: { capability: 0.32, taskPerformance: 0.12, quality: 0.14, reliability: 0.11, latency: 0.07, cost: 0.05, context: 0.09, availability: 0.1 },
  general_conversation: { capability: 0.3, taskPerformance: 0.1, quality: 0.18, reliability: 0.09, latency: 0.09, cost: 0.07, context: 0.07, availability: 0.1 },
  technology_business: { capability: 0.3, taskPerformance: 0.12, quality: 0.16, reliability: 0.1, latency: 0.08, cost: 0.07, context: 0.07, availability: 0.1 },
  data_analysis: { capability: 0.36, taskPerformance: 0.13, quality: 0.12, reliability: 0.13, latency: 0.05, cost: 0.04, context: 0.07, availability: 0.1 },
};

/** Pesos mudam conforme a natureza da solicitação (ex.: cálculo valoriza precisão; escrita valoriza qualidade). */
export function weightsForTask(task: TaskAnalysis): Weights {
  const weights = { ...BASE_WEIGHTS[task.category] };
  if (task.complexity === "high") {
    weights.capability += 0.03;
    weights.quality += 0.02;
    weights.context += 0.03;
    weights.latency = Math.max(0.02, weights.latency - 0.03);
    weights.cost = Math.max(0.02, weights.cost - 0.02);
  } else if (task.complexity === "low") {
    weights.latency += 0.02;
    weights.cost += 0.01;
    weights.context = Math.max(0.02, weights.context - 0.01);
    weights.quality = Math.max(0.02, weights.quality - 0.02);
  }
  if (["json", "code", "table", "list"].includes(task.requestedFormat)) {
    weights.capability += 0.03;
    weights.context += 0.01;
    weights.latency = Math.max(0.02, weights.latency - 0.02);
    weights.cost = Math.max(0.02, weights.cost - 0.02);
  }
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  for (const key of Object.keys(weights) as (keyof Weights)[]) weights[key] = weights[key] / total;
  return weights;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Falhas temporárias deixam de penalizar o provedor depois desta janela. */
const RECOVERY_MS = 10 * 60_000;

/**
 * Aproxima um indicador observado do neutro (0.5) conforme a última evidência
 * envelhece. Assim uma falha temporária não reduz a pontuação para sempre.
 */
function recentBlend(metric: ProviderMetricSnapshot, raw: number, neutral: number, nowMs: number): number {
  const stamp = metric.last_failure_at || metric.last_success_at || metric.updated_at;
  const parsed = stamp ? Date.parse(stamp) : NaN;
  if (!Number.isFinite(parsed)) return raw;
  const age = Math.max(0, nowMs - parsed);
  const recency = clamp01(1 - age / RECOVERY_MS);
  return neutral + (raw - neutral) * recency;
}

function compatibilityFor(descriptor: ProviderDescriptor, task: TaskAnalysis): { compatibility: number; technicalFit: boolean; contextScore: number } {
  const caps = descriptor.capabilities;
  if (caps.kind === "local") {
    if (!task.localCanHandle) {
      // O motor local continua elegível, mas sua compatibilidade real com texto livre é baixa.
      return { compatibility: 0.1, technicalFit: true, contextScore: 1 };
    }
    const intentFloor: Partial<Record<EngineIntent, number>> = {
      math: 0.96,
      csv: 0.95,
      json: 0.95,
      code: 0.86,
      document: 0.86,
      thread: 0.92,
      memory_save: 0.92,
      memory_search: 0.92,
      project_create: 0.92,
      project_list: 0.92,
      provider_status: 0.9,
      help: 0.9,
      smalltalk: 0.9,
    };
    const declared = caps.affinity[task.category] ?? 0.5;
    const floor = intentFloor[task.localIntent];
    return { compatibility: clamp01(floor !== undefined ? Math.max(declared, floor) : declared), technicalFit: true, contextScore: 1 };
  }

  let base = caps.affinity[task.category] ?? 0.8;
  if (task.requiredCapabilities.includes("tools") && !caps.deterministicTools) base *= 0.9;
  if (task.requiredCapabilities.includes("structured_output") && !caps.structuredOutput) base *= 0.94;
  const windowTokens = caps.contextWindow ?? 16_384;
  const needed = task.estimatedInputTokens + task.expectedOutputTokens + 500;
  const technicalFit = needed <= windowTokens * 1.15;
  const contextScore = clamp01(Math.min(1, windowTokens / Math.max(needed, 1)));
  if (!technicalFit) base *= 0.35;
  else if (contextScore < 1) base *= 0.85 + 0.15 * contextScore;
  return { compatibility: clamp01(base), technicalFit, contextScore };
}

export interface ScoreCandidatesInput {
  task: TaskAnalysis;
  descriptors: ProviderDescriptor[];
  metrics: ProviderMetricsMap;
  nowMs?: number;
}

/** Calcula a pontuação adaptativa de cada provedor. Todos permanecem elegíveis. */
export function scoreCandidates(input: ScoreCandidatesInput): CandidateScore[] {
  const { task, descriptors, metrics } = input;
  const nowMs = input.nowMs ?? Date.now();
  const weights = weightsForTask(task);

  const results = descriptors.map((descriptor): CandidateScore => {
    const caps = descriptor.capabilities;
    const entry = metrics.get(descriptor.id);
    const overallObserved = entry?.overall && entry.overall.attempts > 0 ? entry.overall : null;
    // O motor local não tem "indisponibilidade": limitações honestas em texto livre não podem
    // contaminar seu histórico em tarefas determinísticas nem fazê-lo parecer melhor em texto livre.
    const localIncapable = caps.kind === "local" && !task.localCanHandle;
    const localCapable = caps.kind === "local" && task.localCanHandle;
    const categoryObserved = entry?.category && entry.category.attempts > 0 ? entry.category : null;
    const taskObserved = localIncapable ? null : categoryObserved ?? (localCapable ? null : overallObserved);
    const overallForFit = localIncapable ? null : localCapable ? taskObserved : overallObserved;

    const { compatibility, technicalFit, contextScore } = compatibilityFor(descriptor, task);

    const rawTaskSuccess = taskObserved ? taskObserved.successes / taskObserved.attempts : 0.5;
    const rawReliability = overallForFit ? overallForFit.successes / overallForFit.attempts : 0.5;
    const rawQuality = taskObserved ? clamp01(taskObserved.quality_sum / taskObserved.attempts) : 0.5;
    const taskSuccessRate = taskObserved ? recentBlend(taskObserved, rawTaskSuccess, 0.5, nowMs) : 0.5;
    const reliability = overallForFit ? recentBlend(overallForFit, rawReliability, 0.5, nowMs) : 0.5;
    const quality = taskObserved ? recentBlend(taskObserved, rawQuality, 0.5, nowMs) : 0.5;
    const taskPerformance = taskObserved ? clamp01(0.5 * taskSuccessRate + 0.5 * quality) : 0.5;

    const avgLatencyMs = taskObserved ? taskObserved.latency_sum_ms / taskObserved.attempts : null;
    const latency = avgLatencyMs === null ? 0.5 : clamp01(1 / (1 + avgLatencyMs / 2500));

    const estimatedFromTable = caps.estimateCostUsd(task.estimatedInputTokens, task.expectedOutputTokens);
    const observedCost =
      taskObserved && taskObserved.attempts > 0 && taskObserved.tokens_sum > 0 ? taskObserved.cost_sum_usd / taskObserved.attempts : null;
    const estimatedCostUsd = observedCost !== null ? observedCost : estimatedFromTable;
    // Custo conhecido e baixo deve superar o neutro (0.5) de custo desconhecido.
    const cost = estimatedCostUsd === null ? 0.5 : clamp01(1 / (1 + estimatedCostUsd * 50));

    const available = descriptor.available;
    const coolingDown = caps.kind === "external" && isCoolingDown(overallObserved ?? undefined, nowMs);
    const availability = !available ? 0 : caps.kind === "local" ? 1 : coolingDown ? 0.15 : overallObserved && overallObserved.consecutive_failures > 0 ? 0.65 : 1;

    const scores = {
      capability: compatibility,
      taskPerformance,
      quality,
      reliability,
      latency,
      cost,
      context: contextScore,
      availability,
    };
    const total = clamp01(
      weights.capability * scores.capability +
        weights.taskPerformance * scores.taskPerformance +
        weights.quality * scores.quality +
        weights.reliability * scores.reliability +
        weights.latency * scores.latency +
        weights.cost * scores.cost +
        weights.context * scores.context +
        weights.availability * scores.availability,
    );

    const reasons: string[] = [];
    if (caps.kind === "local") {
      if (task.localCanHandle) reasons.push("Motor local compatível: executa a tarefa com ferramentas determinísticas e resultado verificável.");
      else reasons.push("Motor local sem geração de texto livre: responde com limitação honesta quando não há provedor externo.");
    } else {
      reasons.push(
        `Elegível para ${CATEGORY_LABELS[task.category]} (afinidade declarada ${caps.affinity[task.category].toFixed(2)}; nenhuma categoria é bloqueada).`,
      );
    }
    if (taskObserved) {
      const latencyText = avgLatencyMs === null ? "sem latência" : `${Math.round(avgLatencyMs)} ms`;
      reasons.push(
        `Histórico observado: ${taskObserved.successes}/${taskObserved.attempts} sucesso(s), qualidade média ${pct(quality)}, latência média ${latencyText}.`,
      );
    } else {
      reasons.push("Indicadores observados neutros (sem histórico deste provedor para esta tarefa).");
    }
    if (!available) reasons.push("Indisponível no momento: provedor não ativo ou sem chave configurada.");
    if (coolingDown) reasons.push(`Em espera curta após ${overallObserved?.consecutive_failures ?? 0} falha(s) consecutiva(s) recente(s).`);
    if (estimatedCostUsd === null) reasons.push("Custo estimado não disponível para este modelo.");
    else if (estimatedCostUsd === 0) reasons.push("Custo estimado zero (processamento local).");
    else reasons.push(`Custo estimado da solicitação: ~${formatCostUsd(estimatedCostUsd)}.`);
    if (caps.contextWindow !== null) {
      reasons.push(
        technicalFit
          ? `Janela de contexto estimada (${caps.contextWindow} tokens) comporta a solicitação.`
          : `Janela de contexto estimada (${caps.contextWindow} tokens) é menor que o necessário para a tarefa.`,
      );
    }

    return {
      descriptor,
      provider: descriptor.id,
      name: descriptor.name,
      score: total,
      compatibility,
      availability,
      estimatedCostUsd,
      reasons,
      available,
      coolingDown,
      technicalFit,
      observedAttempts: overallObserved?.attempts ?? 0,
      scores,
    };
  });

  return results.sort((a, b) => b.score - a.score);
}
