import type { UserSettings } from "@/lib/settings";
import type { CandidateScore, ProviderDescriptor, RoutingStrategy, TaskAnalysis } from "./types";
import { scoreCandidates, type ProviderMetricsMap } from "./provider-scoring";

export const MAX_ATTEMPTS = 3;

export interface RoutingPlan {
  strategy: RoutingStrategy;
  requested: string;
  /** Provedores disponíveis, na ordem em que serão tentados (limitado por MAX_ATTEMPTS). */
  ordered: CandidateScore[];
  /** Todos os provedores pontuados, inclusive indisponíveis (transparência). */
  scores: CandidateScore[];
  selected: CandidateScore;
  reason: string;
  notice?: string;
  localOnly: boolean;
}

const PROVIDER_CHOICES = ["local", "gemini", "groq", "openrouter"] as const;

function normalizeRequested(value: string | null | undefined): string {
  if (!value || value === "auto") return "auto";
  if (value === "local_first") return "local_first";
  if ((PROVIDER_CHOICES as readonly string[]).includes(value)) return value;
  return "auto";
}

export interface PlanRoutingInput {
  task: TaskAnalysis;
  descriptors: ProviderDescriptor[];
  metrics: ProviderMetricsMap;
  requestedProvider?: string | null;
  settings: Pick<UserSettings, "defaultProvider" | "routingStrategy">;
  nowMs?: number;
}

/**
 * SmartRouter: ordena os provedores elegíveis e explica a seleção.
 * Nenhum provedor é excluído por categoria; só capacidades técnicas reais
 * (disponibilidade, janela de contexto) e o histórico observado afetam a ordem.
 */
export function planRouting(input: PlanRoutingInput): RoutingPlan {
  const { task, descriptors, metrics, settings } = input;
  const requested = normalizeRequested(input.requestedProvider);
  const scores = scoreCandidates({ task, descriptors, metrics, nowMs: input.nowMs });
  const byId = new Map<string, CandidateScore>(scores.map((score) => [score.provider, score] as [string, CandidateScore]));
  const local = byId.get("local");
  if (!local) throw new Error("O motor local precisa estar registrado.");

  const available = scores.filter((score) => score.available);
  const availableByScore = [...available].sort((a, b) => b.score - a.score);
  const withoutProvider = (provider: string): CandidateScore[] => availableByScore.filter((score) => score.provider !== provider);
  const scoreText = (candidate: CandidateScore): string => `Pontuação de adequação ${candidate.score.toFixed(2)}.`;
  const selectReason = (candidate: CandidateScore): string => `${scoreText(candidate)} ${candidate.reasons.slice(0, 3).join(" ")}`.trim();
  const defaultName = (provider: string): string => byId.get(provider)?.name ?? provider;

  const finish = (
    strategy: RoutingStrategy,
    orderedAll: CandidateScore[],
    reason: string,
    options: { localOnly?: boolean; notice?: string } = {},
  ): RoutingPlan => {
    // Nunca repete um provedor e nunca deixa o motor local fora da cadeia: no máximo
    // MAX_ATTEMPTS - 1 provedores externos, com o motor local sempre como última rede.
    const unique = orderedAll.filter((candidate, index, list) => list.findIndex((item) => item.provider === candidate.provider) === index);
    const localScore = unique.find((candidate) => candidate.provider === "local") ?? local;
    const nonLocal = unique.filter((candidate) => candidate.provider !== "local");
    const ordered = unique[0]?.provider === "local"
      ? unique.slice(0, MAX_ATTEMPTS)
      : [...nonLocal.slice(0, MAX_ATTEMPTS - 1), localScore];
    const selected = ordered[0];
    return {
      strategy,
      requested,
      ordered,
      scores,
      selected,
      reason,
      notice: options.notice,
      localOnly: options.localOnly ?? false,
    };
  };

  if (requested === "local") {
    return finish("single", [local], `Somente motor local selecionado. ${selectReason(local)}`, { localOnly: true });
  }

  if (requested === "local_first") {
    return finish("local_first", [local, ...withoutProvider("local")], `Local First: o motor local tenta primeiro; provedores externos entram quando necessário. ${scoreText(local)}`);
  }

  if ((PROVIDER_CHOICES as readonly string[]).includes(requested) && requested !== "local") {
    const target = byId.get(requested);
    if (target?.available) {
      return finish(
        "single",
        [target, ...withoutProvider(requested)],
        `Seleção manual: ${target.name} foi escolhido pelo usuário. ${selectReason(target)}`,
      );
    }
    const chosen = availableByScore[0];
    const notice = `O provedor ${target?.name ?? requested} não está ativo ou não tem chave configurada. Outro motor elegível foi usado.`;
    return finish("adaptive", availableByScore, `${notice} ${selectReason(chosen)}`, { notice });
  }

  // Modo automático: respeita o provedor padrão das configurações e a estratégia salva.
  const defaultProvider = settings.defaultProvider;
  if (defaultProvider === "local") {
    return finish("single", [local], `Configuração padrão: somente motor local. ${selectReason(local)}`, { localOnly: true });
  }
  if (defaultProvider !== "auto") {
    const target = byId.get(defaultProvider);
    if (target?.available) {
      return finish(
        "single",
        [target, ...withoutProvider(defaultProvider)],
        `Provedor padrão das configurações: ${target.name}. ${selectReason(target)}`,
      );
    }
    const chosen = availableByScore[0];
    const notice = `O provedor padrão ${defaultName(defaultProvider)} não está ativo. Roteamento adaptativo escolheu ${chosen.name}.`;
    return finish("adaptive", availableByScore, `${notice} ${selectReason(chosen)}`, { notice });
  }

  if (settings.routingStrategy === "local_first") {
    return finish("local_first", [local, ...withoutProvider("local")], `Local First (configuração): o motor local tenta primeiro; provedores externos entram quando necessário. ${scoreText(local)}`);
  }

  const hasExternalAvailable = available.some((score) => score.provider !== "local");
  if (settings.routingStrategy === "single") {
    const chosen = availableByScore[0];
    return finish("single", availableByScore, `Single Provider: provedor de maior adequação escolhido (${chosen.name}). ${selectReason(chosen)}`);
  }
  const chosen = availableByScore[0];
  const noExternalNote = !hasExternalAvailable && !task.localCanHandle
    ? "Nenhum provedor externo ativo: o motor local responde com seus recursos reais e declara a limitação."
    : "";
  return finish(
    "adaptive",
    availableByScore,
    `Roteamento adaptativo: maior pontuação de adequação entre ${available.length} motor(es) elegível(is). ${selectReason(chosen)}${noExternalNote ? ` ${noExternalNote}` : ""}`,
  );
}
