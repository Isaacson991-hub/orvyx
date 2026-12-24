import { runIntelligence } from "@/intelligence/intelligence-core";
import type { EngineRequest, EngineResult } from "@/intelligence/types";

export type {
  EngineAgentTrace,
  EngineIntent,
  EngineRequest,
  EngineResult,
  EngineStructured,
  RoutingAttempt,
  RoutingInfo,
} from "@/intelligence/types";

export { parseMessageMetadata } from "./local-engine";

/**
 * Ponto de entrada de inteligência da ORVYX.
 * Mantém o contrato anterior (EngineRequest -> EngineResult) e delega ao
 * IntelligenceCore / Smart Router, que decide entre motor local e provedores.
 */
export async function processWithEngine(req: EngineRequest): Promise<EngineResult> {
  return runIntelligence(req);
}
