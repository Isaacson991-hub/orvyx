import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { safeJsonParse } from "@/lib/validation";
import type { ProviderMetricSnapshot, RoutingAttempt, RoutingCandidateSummary, RoutingInfo } from "./types";

export interface RecordAttemptInput {
  userId: string;
  provider: string;
  category: string;
  success: boolean;
  quality: number;
  latencyMs: number;
  tokens?: number | null;
  costUsd?: number | null;
  error?: string | null;
}

/**
 * Registra uma tentativa observada de um provedor, por categoria e no agregado "*".
 * Indicadores começam neutros no cálculo; só são atualizados com execuções reais.
 */
export async function recordAttempt(input: RecordAttemptInput): Promise<void> {
  const db = await ensureMigrated();
  const now = nowIso();
  const quality = Number.isFinite(input.quality) ? Math.min(1, Math.max(0, input.quality)) : 0;
  const latency = Number.isFinite(input.latencyMs) ? Math.max(0, input.latencyMs) : 0;
  const tokens = Number.isFinite(input.tokens ?? NaN) ? Number(input.tokens) : 0;
  const cost = Number.isFinite(input.costUsd ?? NaN) ? Number(input.costUsd) : 0;
  const success = input.success ? 1 : 0;
  const failure = input.success ? 0 : 1;
  const error = input.error ? String(input.error).slice(0, 300) : null;
  for (const category of [input.category, "*"]) {
    await db.run(
      `INSERT INTO provider_metrics
        (id, user_id, provider, category, attempts, successes, failures, quality_sum, latency_sum_ms, tokens_sum, cost_sum_usd, consecutive_failures, last_success_at, last_failure_at, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, provider, category) DO UPDATE SET
         attempts = provider_metrics.attempts + 1,
         successes = provider_metrics.successes + excluded.successes,
         failures = provider_metrics.failures + excluded.failures,
         quality_sum = provider_metrics.quality_sum + excluded.quality_sum,
         latency_sum_ms = provider_metrics.latency_sum_ms + excluded.latency_sum_ms,
         tokens_sum = provider_metrics.tokens_sum + excluded.tokens_sum,
         cost_sum_usd = provider_metrics.cost_sum_usd + excluded.cost_sum_usd,
         consecutive_failures = CASE WHEN excluded.successes > 0 THEN 0 ELSE provider_metrics.consecutive_failures + 1 END,
         last_success_at = COALESCE(excluded.last_success_at, provider_metrics.last_success_at),
         last_failure_at = COALESCE(excluded.last_failure_at, provider_metrics.last_failure_at),
         last_error = excluded.last_error,
         updated_at = excluded.updated_at`,
      [
        crypto.randomUUID(),
        input.userId,
        input.provider,
        category,
        success,
        failure,
        quality,
        latency,
        tokens,
        cost,
        failure,
        input.success ? now : null,
        input.success ? null : now,
        error,
        now,
        now,
      ],
    );
  }
}

interface MetricRow {
  provider: string;
  category: string;
  attempts: number;
  successes: number;
  failures: number;
  quality_sum: number;
  latency_sum_ms: number;
  tokens_sum: number;
  cost_sum_usd: number;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  updated_at: string;
}

function mapMetric(row: MetricRow): ProviderMetricSnapshot {
  return {
    provider: row.provider,
    category: row.category,
    attempts: Number(row.attempts ?? 0),
    successes: Number(row.successes ?? 0),
    failures: Number(row.failures ?? 0),
    quality_sum: Number(row.quality_sum ?? 0),
    latency_sum_ms: Number(row.latency_sum_ms ?? 0),
    tokens_sum: Number(row.tokens_sum ?? 0),
    cost_sum_usd: Number(row.cost_sum_usd ?? 0),
    consecutive_failures: Number(row.consecutive_failures ?? 0),
    last_success_at: row.last_success_at ?? null,
    last_failure_at: row.last_failure_at ?? null,
    last_error: row.last_error ?? null,
    updated_at: row.updated_at,
  };
}

export async function listProviderMetrics(userId: string, provider?: string): Promise<ProviderMetricSnapshot[]> {
  const db = await ensureMigrated();
  const rows = provider
    ? await db.all<MetricRow>(
        "SELECT provider, category, attempts, successes, failures, quality_sum, latency_sum_ms, tokens_sum, cost_sum_usd, consecutive_failures, last_success_at, last_failure_at, last_error, updated_at FROM provider_metrics WHERE user_id = ? AND provider = ?",
        [userId, provider],
      )
    : await db.all<MetricRow>(
        "SELECT provider, category, attempts, successes, failures, quality_sum, latency_sum_ms, tokens_sum, cost_sum_usd, consecutive_failures, last_success_at, last_failure_at, last_error, updated_at FROM provider_metrics WHERE user_id = ?",
        [userId],
      );
  return rows.map(mapMetric);
}

/** Cooldown curto após falhas consecutivas recentes (proteção contra loops e instabilidade). */
export const COOLDOWN_MS = 60_000;
export const COOLDOWN_FAILURE_THRESHOLD = 2;

export function isCoolingDown(metric: ProviderMetricSnapshot | undefined | null, nowMs = Date.now()): boolean {
  if (!metric || metric.consecutive_failures < COOLDOWN_FAILURE_THRESHOLD || !metric.last_failure_at) return false;
  const last = Date.parse(metric.last_failure_at);
  if (!Number.isFinite(last)) return false;
  return nowMs - last < COOLDOWN_MS;
}

export interface RecordDecisionInput {
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  info: Omit<RoutingInfo, "decisionId">;
}

export async function recordDecision(input: RecordDecisionInput): Promise<string> {
  const db = await ensureMigrated();
  const id = crypto.randomUUID();
  const info = input.info;
  await db.run(
    `INSERT INTO routing_decisions
      (id, user_id, conversation_id, message_id, strategy, category, complexity, task_intent, requested, selected_provider, candidates, attempts, status, duration_ms, estimated_cost_usd, evaluation, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.userId,
      input.conversationId ?? null,
      input.messageId ?? null,
      info.strategy,
      info.category,
      info.complexity,
      info.taskIntent,
      info.requested,
      info.selectedProvider,
      JSON.stringify(info.candidates),
      JSON.stringify(info.attempts),
      info.status,
      info.durationMs,
      info.estimatedCostUsd,
      JSON.stringify(info.evaluation),
      nowIso(),
    ],
  );
  return id;
}

export interface RoutingDecisionRow {
  id: string;
  conversationId: string | null;
  strategy: string;
  category: string;
  complexity: string;
  taskIntent: string;
  requested: string;
  selectedProvider: string;
  candidates: RoutingCandidateSummary[];
  attempts: RoutingAttempt[];
  status: string;
  durationMs: number;
  estimatedCostUsd: number | null;
  evaluation: { ok: boolean; score: number; issues: string[] };
  createdAt: string;
}

export async function listRecentDecisions(userId: string, limit = 15): Promise<RoutingDecisionRow[]> {
  const db = await ensureMigrated();
  const rows = await db.all<{
    id: string;
    conversation_id: string | null;
    strategy: string;
    category: string;
    complexity: string;
    task_intent: string;
    requested: string;
    selected_provider: string;
    candidates: string;
    attempts: string;
    status: string;
    duration_ms: number;
    estimated_cost_usd: number | null;
    evaluation: string;
    created_at: string;
  }>(
    "SELECT id, conversation_id, strategy, category, complexity, task_intent, requested, selected_provider, candidates, attempts, status, duration_ms, estimated_cost_usd, evaluation, created_at FROM routing_decisions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, Math.min(Math.max(limit, 1), 100)],
  );
  return rows.map((row) => ({
    id: row.id,
    conversationId: row.conversation_id,
    strategy: row.strategy,
    category: row.category,
    complexity: row.complexity,
    taskIntent: row.task_intent,
    requested: row.requested,
    selectedProvider: row.selected_provider,
    candidates: safeJsonParse<RoutingCandidateSummary[]>(row.candidates, []),
    attempts: safeJsonParse<RoutingAttempt[]>(row.attempts, []),
    status: row.status,
    durationMs: Number(row.duration_ms ?? 0),
    estimatedCostUsd: row.estimated_cost_usd === null || row.estimated_cost_usd === undefined ? null : Number(row.estimated_cost_usd),
    evaluation: safeJsonParse<{ ok: boolean; score: number; issues: string[] }>(row.evaluation, { ok: false, score: 0, issues: [] }),
    createdAt: row.created_at,
  }));
}

export interface ProviderAnalyticsSummary {
  provider: string;
  attempts: number;
  successes: number;
  failures: number;
  successRate: number | null;
  qualityAvg: number | null;
  avgLatencyMs: number | null;
  errorRate: number | null;
  estimatedCostUsd: number | null;
  tokensTotal: number;
  consecutiveFailures: number;
  coolingDown: boolean;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  neutral: boolean;
}

export async function getRoutingAnalytics(userId: string, providerNames: string[] = ["local", "gemini", "groq", "openrouter"]) {
  const [metrics, decisions] = await Promise.all([listProviderMetrics(userId), listRecentDecisions(userId, 15)]);
  const nowMs = Date.now();
  const providers: ProviderAnalyticsSummary[] = providerNames.map((provider) => {
    const overall = metrics.find((m) => m.provider === provider && m.category === "*");
    if (!overall || overall.attempts === 0) {
      return {
        provider,
        attempts: 0,
        successes: 0,
        failures: 0,
        successRate: null,
        qualityAvg: null,
        avgLatencyMs: null,
        errorRate: null,
        estimatedCostUsd: null,
        tokensTotal: 0,
        consecutiveFailures: 0,
        coolingDown: false,
        lastSuccessAt: null,
        lastFailureAt: null,
        lastError: null,
        neutral: true,
      };
    }
    return {
      provider,
      attempts: overall.attempts,
      successes: overall.successes,
      failures: overall.failures,
      successRate: Math.round((overall.successes / overall.attempts) * 1000) / 1000,
      qualityAvg: Math.round((overall.quality_sum / overall.attempts) * 1000) / 1000,
      avgLatencyMs: Math.round(overall.latency_sum_ms / overall.attempts),
      errorRate: Math.round((overall.failures / overall.attempts) * 1000) / 1000,
      estimatedCostUsd: Number(overall.cost_sum_usd.toFixed(8)),
      tokensTotal: overall.tokens_sum,
      consecutiveFailures: overall.consecutive_failures,
      coolingDown: isCoolingDown(overall, nowMs),
      lastSuccessAt: overall.last_success_at,
      lastFailureAt: overall.last_failure_at,
      lastError: overall.last_error,
      neutral: false,
    };
  });
  const totals = {
    decisions: decisions.length,
    attempts: providers.reduce((sum, p) => sum + p.attempts, 0),
    estimatedCostUsd: Number(providers.reduce((sum, p) => sum + (p.estimatedCostUsd ?? 0), 0).toFixed(8)),
  };
  return { providers, recentDecisions: decisions, totals };
}
