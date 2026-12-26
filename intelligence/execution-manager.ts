import { processLocalRequest } from "@/core/local-engine";
import { generateWithExternal, type ExternalProviderId } from "@/providers/service";
import { ProviderRequestError, type ProviderErrorKind } from "@/providers/external";
import { buildSharedContext } from "./context-manager";
import { estimateTokens } from "./provider-capabilities";
import type {
  EngineAgentTrace,
  EngineIntent,
  EngineRequest,
  EngineResult,
  EngineStructured,
  ProviderDescriptor,
  RoutingContextInfo,
  TaskAnalysis,
} from "./types";

export interface ExecutionOutcome {
  provider: ProviderDescriptor["id"];
  kind: "local" | "external";
  providerName: string;
  model: string;
  reply: string;
  intent: EngineIntent;
  structured?: EngineStructured;
  agents: EngineAgentTrace[];
  toolsUsed: string[];
  threadId?: string;
  limitations?: string[];
  totalTokens?: number;
  estimatedCostUsd: number | null;
  latencyMs: number;
  error?: string;
  errorKind?: "provider_error" | "aborted";
  providerErrorKind?: ProviderErrorKind;
  localResult?: EngineResult;
  context?: RoutingContextInfo;
}

export interface ExecuteInput {
  descriptor: ProviderDescriptor;
  req: EngineRequest;
  task: TaskAnalysis;
}

function externalIntent(task: TaskAnalysis): EngineIntent {
  return task.localIntent === "limitation" ? "conversation" : task.localIntent;
}

/** ExecutionManager: executa a solicitação em um provedor específico (local ou externo). */
export async function executeOnProvider(input: ExecuteInput): Promise<ExecutionOutcome> {
  const { descriptor, req, task } = input;
  const started = Date.now();

  if (descriptor.kind === "local") {
    const result = await processLocalRequest({
      userId: req.userId,
      message: req.message,
      conversationId: req.conversationId,
      provider: "local",
      memoryEnabled: req.memoryEnabled,
      history: req.history,
      signal: req.signal,
      ip: req.ip,
    });
    const historyTurns = req.history?.length ?? 0;
    const context: RoutingContextInfo = {
      historyTurns,
      memoryItems: 0,
      estimatedTokens: estimateTokens(req.message) + (req.history ?? []).reduce((sum, turn) => sum + estimateTokens(turn.content), 0),
      redactions: 0,
      truncatedHistory: 0,
    };
    return {
      provider: "local",
      kind: "local",
      providerName: descriptor.name,
      model: result.model,
      reply: result.reply,
      intent: result.intent,
      structured: result.structured,
      agents: result.agents,
      toolsUsed: result.toolsUsed,
      threadId: result.threadId,
      limitations: result.limitations,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - started,
      localResult: { ...result, routing: undefined },
      context,
    };
  }

  const shared = await buildSharedContext({
    userId: req.userId,
    message: req.message,
    history: req.history,
    memoryEnabled: req.memoryEnabled !== false,
    capabilities: descriptor.capabilities,
    task,
  });
  const context: RoutingContextInfo = {
    historyTurns: shared.historyTurns,
    memoryItems: shared.memoryItems.length,
    estimatedTokens: shared.estimatedTokens,
    redactions: shared.redactions,
    truncatedHistory: shared.truncatedHistory,
  };

  if (req.signal?.aborted) {
    return {
      provider: descriptor.id,
      kind: "external",
      providerName: descriptor.name,
      model: descriptor.model,
      reply: "",
      intent: externalIntent(task),
      agents: [],
      toolsUsed: [],
      estimatedCostUsd: null,
      latencyMs: Date.now() - started,
      error: "Requisição cancelada pelo usuário.",
      errorKind: "aborted",
      context,
    };
  }

  try {
    const external = await generateWithExternal(req.userId, descriptor.id as ExternalProviderId, {
      system: shared.system,
      turns: shared.turns,
      signal: req.signal,
    });
    const promptTokens = shared.estimatedTokens;
    const completionTokens = estimateTokens(external.text);
    const cost = descriptor.capabilities.estimateCostUsd(promptTokens, completionTokens);
    return {
      provider: descriptor.id,
      kind: "external",
      providerName: descriptor.name,
      model: external.model,
      reply: external.text,
      intent: externalIntent(task),
      agents: [],
      toolsUsed: [],
      limitations: shared.redactions > 0 ? ["Conteúdo sensível foi redigido antes do envio ao provedor externo."] : [],
      totalTokens: external.totalTokens,
      estimatedCostUsd: cost,
      latencyMs: Date.now() - started,
      context,
    };
  } catch (error) {
    const message =
      error instanceof ProviderRequestError
        ? error.message
        : "O provedor externo falhou por um erro inesperado.";
    return {
      provider: descriptor.id,
      kind: "external",
      providerName: descriptor.name,
      model: descriptor.model,
      reply: "",
      intent: externalIntent(task),
      agents: [],
      toolsUsed: [],
      estimatedCostUsd: null,
      latencyMs: Date.now() - started,
      error: message,
      errorKind: req.signal?.aborted ? "aborted" : "provider_error",
      providerErrorKind: error instanceof ProviderRequestError ? error.kind : "unknown",
      context,
    };
  }
}
