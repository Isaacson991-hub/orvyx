import type { ProviderId } from "@/lib/settings";
import type { ProviderCapabilities, TaskCategory } from "./types";

export const TASK_CATEGORIES: TaskCategory[] = [
  "programming",
  "math_science",
  "philosophy_reasoning",
  "writing_creativity",
  "document_analysis",
  "research_explanation",
  "planning_productivity",
  "general_conversation",
  "technology_business",
  "data_analysis",
];

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  programming: "Programação",
  math_science: "Matemática e ciências",
  philosophy_reasoning: "Filosofia e raciocínio",
  writing_creativity: "Escrita e criatividade",
  document_analysis: "Análise de documentos",
  research_explanation: "Pesquisa e explicações",
  planning_productivity: "Planejamento e produtividade",
  general_conversation: "Conversação geral",
  technology_business: "Tecnologia e negócios",
  data_analysis: "Análise de dados",
};

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

/** Arredonda um custo estimado para exibição em dólares. */
export function formatCostUsd(cost: number | null | undefined): string {
  if (cost === null || cost === undefined || !Number.isFinite(cost)) return "não disponível";
  if (cost === 0) return "US$ 0";
  if (cost < 0.01) return `US$ ${cost.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `US$ ${cost.toFixed(4)}`;
}

function uniformAffinity(value: number): Record<TaskCategory, number> {
  const out = {} as Record<TaskCategory, number>;
  for (const category of TASK_CATEGORIES) out[category] = value;
  return out;
}

function externalAffinity(provider: ProviderId): Record<TaskCategory, number> {
  // Todos os provedores de texto são elegíveis para todas as categorias.
  // A afinidade é igual entre eles; diferenças reais vêm de contexto, custo e histórico observado.
  const base = uniformAffinity(0.8);
  if (provider === "gemini") {
    base.writing_creativity = 0.82;
    base.research_explanation = 0.84;
    base.document_analysis = 0.82;
  } else if (provider === "groq") {
    base.programming = 0.82;
    base.math_science = 0.82;
  } else if (provider === "openrouter") {
    base.technology_business = 0.82;
    base.general_conversation = 0.82;
  }
  return base;
}

/**
 * Janela de contexto estimada a partir da família de modelo conhecida.
 * Modelos desconhecidos usam um limite conservador; o ContextManager corta o
 * contexto para caber no orçamento antes de chamar o provedor.
 */
export function estimateContextWindow(provider: ProviderId, model: string): number {
  const id = model.toLowerCase();
  if (provider === "gemini") {
    if (/gemini-(2\.5|2\.0|1\.5)/.test(id)) return 1_000_000;
    return 32_768;
  }
  if (provider === "groq") {
    if (/(llama-3\.3|llama-3\.1|llama-4|gpt-oss|qwen|deepseek|kimi)/.test(id)) return 131_072;
    if (/mixtral|gemma/.test(id)) return 32_768;
    return 16_384;
  }
  if (provider === "openrouter") {
    if (/gemini/.test(id)) return 1_000_000;
    if (/claude/.test(id)) return 200_000;
    if (/(gpt-4o|gpt-4\.1|llama-3\.3|llama-3\.1|llama-4)/.test(id)) return 128_000;
    if (/deepseek/.test(id)) return 65_536;
    return 16_384;
  }
  return 8_192;
}

interface CostRule {
  pattern: RegExp;
  inputPer1k: number;
  outputPer1k: number;
}

/**
 * Tabela de referência aproximada de preços públicos por 1.000 tokens (USD).
 * Modelos fora da tabela retornam null: a ORVYX não inventa custo.
 */
const COST_RULES: Record<Exclude<ProviderId, "local">, CostRule[]> = {
  gemini: [
    { pattern: /gemini-2\.5-flash/, inputPer1k: 0.0003, outputPer1k: 0.0025 },
    { pattern: /gemini-2\.5-pro/, inputPer1k: 0.00125, outputPer1k: 0.01 },
    { pattern: /gemini-2\.0-flash/, inputPer1k: 0.0001, outputPer1k: 0.0004 },
    { pattern: /gemini-1\.5-flash/, inputPer1k: 0.000075, outputPer1k: 0.0003 },
  ],
  groq: [
    { pattern: /llama-3\.3-70b/, inputPer1k: 0.00059, outputPer1k: 0.00079 },
    { pattern: /llama-3\.1-8b/, inputPer1k: 0.00005, outputPer1k: 0.00008 },
  ],
  openrouter: [
    { pattern: /openai\/gpt-4o-mini/, inputPer1k: 0.00015, outputPer1k: 0.0006 },
    { pattern: /anthropic\/claude-3\.5-haiku/, inputPer1k: 0.0008, outputPer1k: 0.004 },
  ],
};

export function estimateModelCostUsd(provider: ProviderId, model: string, promptTokens: number, completionTokens: number): number | null {
  if (provider === "local") return 0;
  const id = model.toLowerCase();
  const rule = COST_RULES[provider].find((item) => item.pattern.test(id));
  if (!rule) return null;
  const cost = (promptTokens / 1000) * rule.inputPer1k + (completionTokens / 1000) * rule.outputPer1k;
  return Number.isFinite(cost) ? Math.max(0, Number(cost.toFixed(8))) : null;
}

export function getProviderCapabilities(provider: ProviderId, model: string): ProviderCapabilities {
  if (provider === "local") {
    return {
      provider,
      kind: "local",
      label: "Motor local ORVYX",
      freeText: false,
      deterministicTools: true,
      structuredOutput: true,
      toolUse: true,
      modalities: ["text", "csv", "json", "code", "markdown"],
      contextWindow: null,
      maxOutputTokens: 4000,
      declared: [
        "ferramentas-deterministicas",
        "matematica-exata",
        "csv-json",
        "analise-estatica-de-codigo",
        "documentos",
        "memoria",
        "projetos",
        "fios-de-intencao",
      ],
      affinity: {
        programming: 0.86,
        math_science: 0.95,
        philosophy_reasoning: 0.2,
        writing_creativity: 0.12,
        document_analysis: 0.86,
        research_explanation: 0.5,
        planning_productivity: 0.9,
        general_conversation: 0.12,
        technology_business: 0.55,
        data_analysis: 0.95,
      },
      estimateCostUsd: () => 0,
    };
  }

  return {
    provider,
    kind: "external",
    label: provider === "gemini" ? "Google Gemini" : provider === "groq" ? "Groq" : "OpenRouter",
    freeText: true,
    deterministicTools: false,
    structuredOutput: false,
    toolUse: false,
    modalities: ["text"],
    contextWindow: estimateContextWindow(provider, model),
    maxOutputTokens: 1200,
    declared: ["texto-livre", "conversa", "explicacoes", "geracao-de-texto"],
    affinity: externalAffinity(provider),
    estimateCostUsd: (promptTokens, completionTokens) => estimateModelCostUsd(provider, model, promptTokens, completionTokens),
  };
}
