import type { LucideIcon } from "lucide-react";

export type UiTone = "violet" | "green" | "amber" | "red" | "blue" | "pink" | "gray";

const THREAD_LABELS: Record<string, string> = {
  pending: "Pendente",
  planning: "Planejando",
  running: "Em execução",
  awaiting_approval: "Aguardando aprovação",
  completed: "Concluído",
  failed: "Falhou",
  cancelled: "Cancelado",
};

const THREAD_TONES: Record<string, UiTone> = {
  pending: "gray",
  planning: "violet",
  running: "blue",
  awaiting_approval: "amber",
  completed: "green",
  failed: "red",
  cancelled: "gray",
};

export function threadLabel(status: string): string {
  return THREAD_LABELS[status] ?? status;
}

export function threadTone(status: string): UiTone {
  return THREAD_TONES[status] ?? "gray";
}

const STEP_LABELS: Record<string, string> = {
  pending: "Pendente",
  running: "Em execução",
  completed: "Concluída",
  failed: "Falhou",
  cancelled: "Cancelada",
};

const STEP_TONES: Record<string, UiTone> = {
  pending: "gray",
  running: "blue",
  completed: "green",
  failed: "red",
  cancelled: "gray",
};

export function stepLabel(status: string): string {
  return STEP_LABELS[status] ?? status;
}

export function stepTone(status: string): UiTone {
  return STEP_TONES[status] ?? "gray";
}

const LAYER_LABELS: Record<string, string> = {
  short_term: "Curto prazo",
  long_term: "Longo prazo",
  operational: "Operacional",
};

const LAYER_TONES: Record<string, UiTone> = {
  short_term: "blue",
  long_term: "violet",
  operational: "amber",
};

export function layerLabel(layer: string): string {
  return LAYER_LABELS[layer] ?? layer;
}

export function layerTone(layer: string): UiTone {
  return LAYER_TONES[layer] ?? "gray";
}

export function providerStatusLabel(status: string, enabled: boolean, hasKey: boolean): string {
  if (status === "ready") return "Disponível";
  if (status === "error") return "Erro de configuração";
  if (enabled) return "Ativo";
  if (hasKey) return "Desativado";
  return "Não configurado";
}

export function providerTone(status: string, enabled: boolean, hasKey: boolean): UiTone {
  if (status === "ready") return "green";
  if (status === "error") return "red";
  if (enabled) return "violet";
  if (hasKey) return "amber";
  return "gray";
}

export function severityTone(severity: string): UiTone {
  if (severity === "high") return "red";
  if (severity === "medium") return "amber";
  if (severity === "low") return "blue";
  return "gray";
}

export function severityLabel(severity: string): string {
  return { high: "Alta", medium: "Média", low: "Baixa", info: "Info" }[severity] ?? severity;
}

export const AGENT_ROLE_SHORT: Record<string, string> = {
  nucleo: "Coordenação",
  estrategista: "Planejamento",
  construtor: "Técnico",
  critico: "Revisão",
  criador: "Criação",
  pesquisador: "Pesquisa",
  analista: "Dados",
  executor: "Execução",
  curador: "Memória",
};

export type { LucideIcon };
