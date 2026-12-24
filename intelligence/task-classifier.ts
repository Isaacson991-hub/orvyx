import { detectLocalIntent } from "@/core/local-engine";
import { estimateTokens } from "./provider-capabilities";
import type { EngineIntent, RequestedFormat, TaskAnalysis, TaskCategory, TaskComplexity, TaskIntentKind } from "./types";

const DETERMINISTIC_INTENTS = new Set<EngineIntent>([
  "math",
  "csv",
  "json",
  "code",
  "document",
  "thread",
  "memory_save",
  "memory_search",
  "project_create",
  "project_list",
  "provider_status",
  "help",
  "smalltalk",
]);

function detectRequestedFormat(text: string): RequestedFormat {
  if (/\b(responda|retorne|devolva|responder|formato|sa[ií]da)\b[^.\n]{0,40}\bjson\b|\bem json\b|\bsomente json\b|\bapenas json\b|\bjson v[aá]lido\b/i.test(text)) return "json";
  if (/\b(tabela|tabular|em colunas)\b/i.test(text)) return "table";
  if (/\b(em c[oó]digo|bloco de c[oó]digo|retorne o c[oó]digo|somente c[oó]digo)\b/i.test(text)) return "code";
  if (/\b(t[oó]picos|topicos|lista numerada|lista com marcadores|em lista|bullet points?|em itens)\b/i.test(text)) return "list";
  if (/\b(curto|curta|breve|conciso|concis[ae]|resuma em uma frase|poucas palavras)\b/i.test(text)) return "short";
  if (/\b(detalhad[oa]|longo|longa|completo|completa|aprofunde|extenso|extensa)\b/i.test(text)) return "long";
  return "text";
}

function detectCategory(text: string, lower: string, localIntent: EngineIntent): { category: TaskCategory; reason: string } {
  if (localIntent === "csv" || localIntent === "json") return { category: "data_analysis", reason: "dados estruturados detectados (CSV/JSON)" };
  if (localIntent === "code") return { category: "programming", reason: "bloco de código detectado" };
  if (localIntent === "document") return { category: "document_analysis", reason: "documento detectado" };
  if (localIntent === "math") return { category: "math_science", reason: "expressão matemática detectada" };
  if (localIntent === "thread" || localIntent === "memory_save" || localIntent === "memory_search" || localIntent === "project_create" || localIntent === "project_list") {
    return { category: "planning_productivity", reason: "comando de planejamento, memória ou projeto" };
  }
  if (localIntent === "provider_status") return { category: "technology_business", reason: "consulta de provedores" };

  if (/\b(poema|poesia|hist[oó]ria|conto|cr[oô]nica|reda[cç][aã]o|roteiro|slogan|lema|criativ[oa]|escreva um|escreva uma|componha|invente|narrativa|personagem|fic[cç][aã]o|m[uú]sica|letra de m[uú]sica)\b/i.test(text)) {
    return { category: "writing_creativity", reason: "pedido de escrita ou criação" };
  }
  if (/\b(filosofia|filos[oó]fic|ética|etica|moral|existencial|metaf[ií]sica|epistemologia|consci[eê]ncia|livre-arb[ií]trio|argumento|fal[aá]cia|silogismo|dial[eé]tica|racioc[ií]nio l[oó]gico)\b/i.test(text)) {
    return { category: "philosophy_reasoning", reason: "tema filosófico ou de raciocínio" };
  }
  if (/\b(function|def |class |const |let |var |import |export |=>|SELECT\s+.+FROM|console\.log|programa[cç][aã]o|c[oó]digo|bug|refator|typescript|javascript|python|sql|api|endpoint|algoritmo)\b/i.test(text)) {
    return { category: "programming", reason: "termos de programação" };
  }
  if (/\b(csv|planilha|dataset|dados|tabela|estat[ií]stica|m[eé]dia|mediana|correla[cç][aã]o|gr[aá]fico|an[aá]lise de dados|banco de dados|m[eé]tricas?)\b/i.test(lower)) {
    return { category: "data_analysis", reason: "termos de dados e análise" };
  }
  if (/\b(matem[aá]tica|calcule|calcular|equa[cç][aã]o|f[aá]rmula|f[ií]sica|qu[ií]mica|biologia|gen[eé]tica|astronomia|geometria|probabilidade|derivada|integral|teorema|ci[eê]ncia|energia|mol[eé]cula|relatividade|gravidade|quantica|qu[aâ]ntica)\b/i.test(lower)) {
    return { category: "math_science", reason: "termos de matemática ou ciências" };
  }
  if (/\b(planej|plano|planejamento|cronograma|meta|metas|objetivo|tarefa|prioridade|produtividade|rotina|checklist|passo a passo|organizar)\b/i.test(lower)) {
    return { category: "planning_productivity", reason: "termos de planejamento e produtividade" };
  }
  if (/\b(pesquis|explique|explicar|o que [eé]|como funciona|por que|porque|qual [eé] a diferen[cç]a|compare|comparar|resuma|resumir|defina|conceito|hist[oó]ria de|origem de|quem foi)\b/i.test(lower)) {
    return { category: "research_explanation", reason: "pedido de pesquisa ou explicação" };
  }
  if (/\b(tecnologia|neg[oó]cio|negocios|mercado|empresa|estrat[eé]gia|estrategia|financ|investimento|produto|startup|gest[aã]o|economia|marketing|vendas|lideran[cç]a)\b/i.test(lower)) {
    return { category: "technology_business", reason: "termos de tecnologia e negócios" };
  }
  return { category: "general_conversation", reason: "conversa geral" };
}

/** Classificador determinístico de tarefa (categoria, complexidade, intenção e capacidades). */
export function classifyTask(message: string, history: { role: string; content: string }[] = []): TaskAnalysis {
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();
  const localIntent = detectLocalIntent(trimmed);
  const localCanHandle = DETERMINISTIC_INTENTS.has(localIntent);

  const estimatedInputTokens = estimateTokens(trimmed) + history.reduce((sum, turn) => sum + estimateTokens(turn.content), 0);
  const { category, reason: categoryReason } = detectCategory(trimmed, lower, localIntent);
  const requestedFormat = detectRequestedFormat(trimmed);
  const hasCodeBlock = /```[a-zA-Z0-9_+-]*[\s\S]*?```/.test(trimmed);
  const questionCount = (trimmed.match(/\?/g) ?? []).length;

  const highSignals =
    estimateTokens(trimmed) > 600 ||
    trimmed.length > 2400 ||
    questionCount >= 3 ||
    /\b(passo a passo|arquitetura|projete|projetar|refatore|refatorar|otimize|otimizar|implemente|implementar|desenvolva um sistema|an[aá]lise profunda|detalhadamente|m[uú]ltiplas etapas|compare .+ e .+)\b/i.test(trimmed) ||
    (hasCodeBlock && /\b(complex|v[aá]rias fun[cç][oõ]es|m[uú]ltiplos arquivos|sistema)\b/i.test(trimmed));
  const mediumSignals =
    estimateTokens(trimmed) > 140 ||
    hasCodeBlock ||
    questionCount >= 2 ||
    /\b(explique|explicar|analise|analisar|compare|comparar|resuma|resumir|detalh|descreva)\b/i.test(trimmed);

  let complexity: TaskComplexity = "low";
  if (highSignals) complexity = "high";
  else if (mediumSignals) complexity = "medium";

  let intentKind: TaskIntentKind = "conversation";
  if (localCanHandle) intentKind = "deterministic_task";
  else if (category === "writing_creativity") intentKind = "creative";
  else if (category === "planning_productivity") intentKind = "planning";
  else if (category === "data_analysis" || category === "document_analysis") intentKind = "analysis";
  else if (category === "research_explanation" || /\?\s*$/.test(trimmed)) intentKind = "question";

  const capabilities = new Set<string>();
  if (localIntent === "math") capabilities.add("math");
  else if (category === "math_science" && /\b(calcule|calcular|c[aá]lculo|quanto|equa[cç][aã]o|express[aã]o|soma|multiplique|divida|raiz|resultado|probabilidade|teorema|derivada|integral)\b/i.test(trimmed)) capabilities.add("math");
  if (localIntent === "csv" || localIntent === "json" || category === "data_analysis") capabilities.add("data_analysis");
  if (localIntent === "code" || category === "programming") capabilities.add("code");
  if (localIntent === "document" || category === "document_analysis") capabilities.add("document_analysis");
  if (["thread", "memory_save", "memory_search", "project_create", "project_list"].includes(localIntent)) capabilities.add("tools");
  if (hasCodeBlock || /```(csv|json)/i.test(trimmed)) capabilities.add("structured_data");
  if (category === "writing_creativity") capabilities.add("creative_writing");
  if (category === "philosophy_reasoning" || category === "research_explanation") capabilities.add("reasoning");
  if (estimatedInputTokens > 1500 || history.length > 6) capabilities.add("long_context");
  if (requestedFormat !== "text") capabilities.add("structured_output");
  if (!capabilities.size) capabilities.add("conversation");

  let expectedOutputTokens = 500;
  if (requestedFormat === "short") expectedOutputTokens = 120;
  else if (requestedFormat === "long") expectedOutputTokens = 1600;
  else if (requestedFormat === "json" || requestedFormat === "code" || requestedFormat === "table" || requestedFormat === "list") expectedOutputTokens = 700;
  else if (complexity === "high") expectedOutputTokens = 1200;
  else if (complexity === "medium") expectedOutputTokens = 800;

  return {
    category,
    complexity,
    intentKind,
    localIntent,
    requiredCapabilities: Array.from(capabilities),
    requestedFormat,
    needsTools: localCanHandle && capabilities.has("tools"),
    localCanHandle,
    estimatedInputTokens,
    expectedOutputTokens,
    reasons: [categoryReason, `intenção local: ${localIntent}`, `complexidade: ${complexity}`],
  };
}
