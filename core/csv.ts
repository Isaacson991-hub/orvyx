/** Deterministic CSV / structured data analysis. */

export interface CsvTable {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
  truncated: boolean;
  totalRows: number;
}

export interface NumericStats {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  sum: number;
  stdDev: number;
}

export interface ColumnProfile {
  name: string;
  type: "number" | "date" | "text" | "empty";
  missing: number;
  unique: number;
  stats?: NumericStats;
  topValues?: { value: string; count: number }[];
}

export interface CsvAnalysis {
  rowCount: number;
  columnCount: number;
  columns: ColumnProfile[];
  quality: { missingCells: number; duplicateRows: number; completenessPercent: number };
  preview: Record<string, string>[];
  truncated: boolean;
}

export class DataAnalysisError extends Error {}

export function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = 0;
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(input: string, options: { maxRows?: number; delimiter?: string } = {}): CsvTable {
  const maxRows = options.maxRows ?? 2000;
  const text = input.replace(/^\uFEFF/, "").trim();
  if (!text) throw new DataAnalysisError("O conteúdo CSV está vazio.");
  if (text.length > 300_000) throw new DataAnalysisError("O CSV excede o limite de 300 mil caracteres.");
  const delimiter = options.delimiter ?? detectDelimiter(text);
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const source = text;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) records.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new DataAnalysisError("Há aspas abertas sem fechamento no CSV.");
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) records.push(row);
  }
  if (records.length < 2) throw new DataAnalysisError("O CSV precisa de uma linha de cabeçalho e pelo menos uma linha de dados.");
  const rawHeaders = records[0].map((h, i) => h.trim() || `coluna_${i + 1}`);
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((header) => {
    const count = seen.get(header) ?? 0;
    seen.set(header, count + 1);
    return count === 0 ? header : `${header}_${count + 1}`;
  });
  const expected = headers.length;
  const dataRecords = records.slice(1);
  const truncated = dataRecords.length > maxRows;
  const limited = truncated ? dataRecords.slice(0, maxRows) : dataRecords;
  const rows = limited.map((cells) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < expected; i++) obj[headers[i]] = (cells[i] ?? "").trim();
    return obj;
  });
  return { headers, rows, delimiter, truncated, totalRows: dataRecords.length };
}

function numericStats(values: number[]): NumericStats {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, n) => acc + n, 0);
  const mean = sum / values.length;
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const variance = values.reduce((acc, n) => acc + (n - mean) ** 2, 0) / values.length;
  return {
    count: values.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: Number(mean.toPrecision(10)),
    median: Number(median.toPrecision(10)),
    sum: Number(sum.toPrecision(12)),
    stdDev: Number(Math.sqrt(variance).toPrecision(10)),
  };
}

function isDateLike(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(value) || /^\d{2}\/\d{2}\/\d{4}$/.test(value);
}

export function analyzeTable(table: CsvTable): CsvAnalysis {
  const { headers, rows } = table;
  const columns: ColumnProfile[] = headers.map((name) => {
    const values = rows.map((row) => (row[name] ?? "").trim());
    const missing = values.filter((v) => v === "").length;
    const present = values.filter((v) => v !== "");
    const unique = new Set(present).size;
    if (!present.length) return { name, type: "empty", missing, unique: 0 };
    const numericValues = present.map((v) => Number(v.replace(/\s/g, "").replace(",", ".")));
    const allNumeric = numericValues.every((n) => Number.isFinite(n));
    if (allNumeric) {
      return { name, type: "number", missing, unique, stats: numericStats(numericValues) };
    }
    if (present.every(isDateLike)) return { name, type: "date", missing, unique };
    const counts = new Map<string, number>();
    for (const value of present) counts.set(value, (counts.get(value) ?? 0) + 1);
    const topValues = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));
    return { name, type: "text", missing, unique, topValues };
  });
  const totalCells = rows.length * headers.length;
  const missingCells = columns.reduce((acc, col) => acc + col.missing, 0);
  const fingerprints = new Set(rows.map((row) => JSON.stringify(headers.map((h) => row[h]))));
  return {
    rowCount: rows.length,
    columnCount: headers.length,
    columns,
    quality: {
      missingCells,
      duplicateRows: rows.length - fingerprints.size,
      completenessPercent: totalCells ? Number((((totalCells - missingCells) / totalCells) * 100).toFixed(2)) : 100,
    },
    preview: rows.slice(0, 5),
    truncated: table.truncated,
  };
}

export function analyzeCsv(text: string): { table: CsvTable; analysis: CsvAnalysis } {
  const table = parseCsv(text);
  return { table, analysis: analyzeTable(table) };
}

export function describeJson(input: unknown): Record<string, unknown> {
  let maxDepth = 0;
  let nodes = 0;
  function walk(value: unknown, depth: number): void {
    nodes++;
    if (depth > maxDepth) maxDepth = depth;
    if (nodes > 20_000) return;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 500)) walk(item, depth + 1);
    } else if (value && typeof value === "object") {
      for (const item of Object.values(value as Record<string, unknown>).slice(0, 500)) walk(item, depth + 1);
    }
  }
  walk(input, 1);
  const rootType = Array.isArray(input) ? "array" : input === null ? "null" : typeof input;
  const result: Record<string, unknown> = { rootType, nodeCount: Math.min(nodes, 20_000), maxDepth };
  if (Array.isArray(input)) {
    result.length = input.length;
    const objects = input.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
    if (objects.length) {
      const fields = Array.from(new Set(objects.flatMap((obj) => Object.keys(obj))));
      result.fields = fields.map((field) => {
        const present = objects.filter((obj) => field in obj).length;
        const types = Array.from(
          new Set(
            objects
              .map((obj) => obj[field])
              .filter((v) => v !== null && v !== undefined)
              .map((v) => (Array.isArray(v) ? "array" : typeof v)),
          ),
        );
        return { field, presence: Number(((present / objects.length) * 100).toFixed(1)), types };
      });
    }
  } else if (input && typeof input === "object") {
    result.keys = Object.keys(input as Record<string, unknown>);
  } else {
    result.sample = input;
  }
  return result;
}

export type TransformOperation = "sort" | "filter" | "select" | "aggregate";

export function transformRows(
  rows: Record<string, unknown>[],
  operation: TransformOperation,
  options: { field?: string; value?: string; direction?: "asc" | "desc"; fields?: string[]; limit?: number } = {},
): { rows?: Record<string, unknown>[]; aggregate?: Record<string, unknown>; operation: TransformOperation } {
  if (!Array.isArray(rows) || rows.length === 0) throw new DataAnalysisError("Informe uma lista não vazia em 'rows'.");
  if (rows.length > 5000) throw new DataAnalysisError("Limite de 5000 linhas por transformação.");
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 1000);
  const allKeys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  if (operation !== "select" && (!options.field || !allKeys.includes(options.field))) {
    throw new DataAnalysisError(`Informe o campo "field". Campos disponíveis: ${allKeys.join(", ") || "nenhum"}.`);
  }
  if (operation === "sort") {
    const field = options.field!;
    const direction = options.direction === "desc" ? -1 : 1;
    const sorted = [...rows].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      const an = typeof av === "number" ? av : Number(av);
      const bn = typeof bv === "number" ? bv : Number(bv);
      if (Number.isFinite(an) && Number.isFinite(bn)) return (an - bn) * direction;
      return String(av ?? "").localeCompare(String(bv ?? "")) * direction;
    });
    return { rows: sorted.slice(0, limit), operation };
  }
  if (operation === "filter") {
    const field = options.field!;
    const needle = (options.value ?? "").toLowerCase();
    return {
      rows: rows.filter((row) => String(row[field] ?? "").toLowerCase().includes(needle)).slice(0, limit),
      operation,
    };
  }
  if (operation === "select") {
    const fields = (options.fields ?? []).filter((f) => allKeys.includes(f));
    if (!fields.length) throw new DataAnalysisError(`Informe "fields" com campos existentes: ${allKeys.join(", ")}.`);
    return { rows: rows.slice(0, limit).map((row) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]))), operation };
  }
  // aggregate: sum, mean, min, max, count of numeric values (or non-empty count)
  const field = options.field!;
  const numbers = rows.map((row) => Number(row[field])).filter((n) => Number.isFinite(n));
  if (!numbers.length) throw new DataAnalysisError(`O campo "${field}" não contém valores numéricos.`);
  const sum = numbers.reduce((acc, n) => acc + n, 0);
  return {
    operation,
    aggregate: {
      field,
      count: numbers.length,
      sum: Number(sum.toPrecision(12)),
      mean: Number((sum / numbers.length).toPrecision(10)),
      min: Math.min(...numbers),
      max: Math.max(...numbers),
    },
  };
}
