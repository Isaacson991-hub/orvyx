import type { ProviderId } from "@/lib/settings";

/* ============================================================
   Tipos do motor de inteligência (compatíveis com o contrato antigo)
   ============================================================ */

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

/* ============================================================
   Classificação de tarefa
   ============================================================ */

export type TaskCategory =
  | "programming"
  | "math_science"
  | "philosophy_reasoning"
  | "writing_creativity"
  | "document_analysis"
  | "research_explanation"
  | "planning_productivity"
  | "general_conversation"
  | "technology_business"
  | "data_analysis";

export type TaskComplexity = "low" | "medium" | "high";
export type TaskIntentKind = "deterministic_task" | "creative" | "analysis" | "planning" | "question" | "conversation";
export type RequestedFormat = "json" | "list" | "table" | "code" | "short" | "long" | "text";

export interface TaskAnalysis {
  category: TaskCategory;
  complexity: TaskComplexity;
  intentKind: TaskIntentKind;
  /** Intenção que o motor local reconheceria para esta mensagem (sem executar). */
  localIntent: EngineIntent;
  requiredCapabilities: string[];
  requestedFormat: RequestedFormat;
  needsTools: boolean;
  localCanHandle: boolean;
  estimatedInputTokens: number;
  expectedOutputTokens: number;
  reasons: string[];
}

/* ============================================================
   Provedores, capacidades e pontuação
   ============================================================ */

export type ProviderKind = "local" | "external";

export interface ProviderCapabilities {
  provider: ProviderId;
  kind: ProviderKind;
  label: string;
  /** Gera texto livre (LLM). O motor local não tem essa capacidade. */
  freeText: boolean;
  /** Executa ferramentas determinísticas locais. Provedores externos atuais não têm. */
  deterministicTools: boolean;
  structuredOutput: boolean;
  toolUse: boolean;
  modalities: string[];
  /** Limite estimado de contexto em tokens. null = sem limite local. */
  contextWindow: number | null;
  maxOutputTokens: number;
  declared: string[];
  /** Afinidade declarada (0..1) por categoria. Indicador de especialidade, nunca bloqueio. */
  affinity: Record<TaskCategory, number>;
  /** Custo estimado em USD; null quando não há tabela confiável para o modelo. */
  estimateCostUsd: (promptTokens: number, completionTokens: number) => number | null;
}

export interface ProviderDescriptor {
  id: ProviderId;
  name: string;
  kind: ProviderKind;
  model: string;
  enabled: boolean;
  configured: boolean;
  available: boolean;
  capabilities: ProviderCapabilities;
}

export interface ProviderMetricSnapshot {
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

export interface CandidateScore {
  descriptor: ProviderDescriptor;
  provider: ProviderId;
  name: string;
  score: number;
  compatibility: number;
  availability: number;
  estimatedCostUsd: number | null;
  reasons: string[];
  available: boolean;
  coolingDown: boolean;
  technicalFit: boolean;
  observedAttempts: number;
  scores: {
    capability: number;
    taskPerformance: number;
    quality: number;
    reliability: number;
    latency: number;
    cost: number;
    context: number;
    availability: number;
  };
}

/* ============================================================
   Execução, avaliação, roteamento e transparência
   ============================================================ */

export type RoutingStrategy = "adaptive" | "local_first" | "single";
export type RoutingStatus = "completed" | "completed_with_fallback" | "completed_with_limitations" | "failed";

export interface RoutingAttempt {
  provider: string;
  providerName: string;
  model: string | null;
  status: "success" | "failed" | "inadequate" | "skipped";
  durationMs: number;
  quality?: number;
  error?: string | null;
  errorKind?: string | null;
  reason?: string | null;
  estimatedCostUsd?: number | null;
  tokens?: number | null;
}

export interface RoutingCandidateSummary {
  provider: string;
  name: string;
  score: number;
  available: boolean;
  coolingDown?: boolean;
  selected?: boolean;
  reason: string;
}

export interface RoutingContextInfo {
  historyTurns: number;
  memoryItems: number;
  estimatedTokens: number;
  redactions: number;
  truncatedHistory: number;
}

export interface RoutingEvaluation {
  ok: boolean;
  score: number;
  issues: string[];
}

export interface RoutingInfo {
  strategy: RoutingStrategy;
  requested: string;
  selectedProvider: string;
  selectedName: string;
  engine: string;
  reason: string;
  status: RoutingStatus;
  durationMs: number;
  attempts: RoutingAttempt[];
  attemptsCount: number;
  estimatedCostUsd: number | null;
  category: TaskCategory;
  categoryLabel: string;
  complexity: TaskComplexity;
  taskIntent: TaskIntentKind;
  requiredCapabilities: string[];
  requestedFormat: RequestedFormat;
  evaluation: RoutingEvaluation;
  candidates: RoutingCandidateSummary[];
  context?: RoutingContextInfo;
  decisionId?: string;
}

export interface EngineResult {
  provider: "local" | "gemini" | "groq" | "openrouter";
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
  routing?: RoutingInfo;
}
