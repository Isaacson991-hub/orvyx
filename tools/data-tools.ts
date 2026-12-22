import { analyzeCsv, analyzeTable, DataAnalysisError, describeJson, parseCsv, transformRows, TransformOperation } from "@/core/csv";
import { badRequest } from "@/lib/validation";
import { registerTool } from "./registry";

function rethrowData(error: unknown): never {
  if (error instanceof DataAnalysisError) throw badRequest(error.message);
  throw error;
}

registerTool({
  id: "data.csv",
  name: "Análise de CSV",
  category: "data",
  description: "Lê CSV (vírgula, ponto e vírgula, tabulação ou pipe), infere tipos e calcula estatísticas descritivas, qualidade e valores frequentes.",
  inputSchema: [
    { name: "csv", type: "string", description: "Conteúdo CSV completo, incluindo cabeçalho.", required: true, minLength: 5, maxLength: 300_000 },
    { name: "maxRows", type: "integer", description: "Máximo de linhas analisadas (1 a 2000).", min: 1, max: 2000, default: 2000 },
  ],
  risk: "low",
  allowedAgents: ["analista", "executor"],
  async execute(input) {
    try {
      const maxRows = Number(input.maxRows ?? 2000);
      const analysis = maxRows < 2000 ? analyzeTable(parseCsv(String(input.csv), { maxRows })) : analyzeCsv(String(input.csv)).analysis;
      const numeric = analysis.columns.filter((col) => col.type === "number").map((col) => col.name);
      const summary = `CSV com ${analysis.rowCount} linha(s) e ${analysis.columnCount} coluna(s); ${analysis.quality.completenessPercent}% de preenchimento; ${analysis.quality.missingCells} célula(s) vazia(s); ${analysis.quality.duplicateRows} linha(s) duplicada(s). Colunas numéricas: ${numeric.length ? numeric.join(", ") : "nenhuma"}.`;
      return {
        summary,
        data: analysis,
        limitations: [
          "Análise descritiva. Relações entre colunas não são inferidas como causalidade.",
          ...(analysis.truncated ? ["O conjunto foi truncado no limite de linhas."] : []),
        ],
      };
    } catch (error) {
      rethrowData(error);
    }
  },
});

registerTool({
  id: "data.json",
  name: "Análise de JSON",
  category: "data",
  description: "Valida um JSON e descreve sua estrutura: tipo raiz, profundidade, campos, presença e tipos.",
  inputSchema: [{ name: "json", type: "string", description: "Texto JSON válido.", required: true, minLength: 2, maxLength: 200_000 }],
  risk: "low",
  allowedAgents: ["analista", "executor"],
  async execute(input) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(input.json));
    } catch {
      throw badRequest("JSON inválido. Verifique vírgulas, aspas e chaves.");
    }
    const description = describeJson(parsed);
    return {
      summary: `JSON válido do tipo ${String(description.rootType)}${typeof description.length === "number" ? ` com ${description.length} item(ns)` : ""}; profundidade máxima ${description.maxDepth}.`,
      data: description,
    };
  },
});

registerTool({
  id: "data.transform",
  name: "Transformação de dados",
  category: "data",
  description: "Ordena, filtra, seleciona campos ou agrega (soma, média, mínimo, máximo, contagem) uma lista de objetos.",
  inputSchema: [
    { name: "rows", type: "array", description: "Lista de objetos (máx. 5000).", required: true },
    { name: "operation", type: "enum", description: "Operação.", required: true, enumValues: ["sort", "filter", "select", "aggregate"] },
    { name: "field", type: "string", description: "Campo alvo de sort, filter ou aggregate.", maxLength: 80 },
    { name: "value", type: "string", description: "Texto procurado em filter (contém, sem diferenciar maiúsculas).", maxLength: 200 },
    { name: "direction", type: "enum", description: "Direção de sort.", enumValues: ["asc", "desc"], default: "asc" },
    { name: "fields", type: "array", description: "Campos a manter em select." },
    { name: "limit", type: "integer", description: "Máximo de linhas retornadas (1 a 1000).", min: 1, max: 1000, default: 100 },
  ],
  risk: "low",
  allowedAgents: ["analista", "executor"],
  async execute(input) {
    try {
      const result = transformRows(input.rows as Record<string, unknown>[], input.operation as TransformOperation, {
        field: input.field as string | undefined,
        value: input.value as string | undefined,
        direction: input.direction as "asc" | "desc" | undefined,
        fields: input.fields as string[] | undefined,
        limit: input.limit as number | undefined,
      });
      const count = result.rows ? result.rows.length : Object.keys(result.aggregate ?? {}).length;
      return {
        summary: `Transformação "${result.operation}" concluída com ${count} ${result.rows ? "linha(s)" : "indicador(es)"}.`,
        data: result,
      };
    } catch (error) {
      rethrowData(error);
    }
  },
});
