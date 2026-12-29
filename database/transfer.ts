import type { Db } from "./types";
import type { PgQueryable } from "./postgres";

/**
 * Data export/import and integrity verification shared by the D1 -> Supabase
 * migration, Supabase backups and restoration. The export is plain JSON with
 * deterministic checksums so it can be verified without a database.
 */

export const DATA_TABLES = [
  "users",
  "user_settings",
  "conversations",
  "messages",
  "projects",
  "project_files",
  "intention_threads",
  "intention_steps",
  "agent_executions",
  "tool_executions",
  "providers",
  "provider_metrics",
  "routing_decisions",
  "memories",
  "audit_logs",
  "sessions",
  "rate_limits",
] as const;

export type DataTable = (typeof DATA_TABLES)[number];

export const CONTROL_TABLES = ["_migrations"] as const;
export const ALL_TABLES = [...DATA_TABLES, ...CONTROL_TABLES] as const;
export type OrvyxTable = (typeof ALL_TABLES)[number];

export const TABLE_PRIMARY_KEYS: Record<OrvyxTable, string> = {
  users: "id",
  user_settings: "user_id",
  conversations: "id",
  messages: "id",
  projects: "id",
  project_files: "id",
  intention_threads: "id",
  intention_steps: "id",
  agent_executions: "id",
  tool_executions: "id",
  providers: "id",
  provider_metrics: "id",
  routing_decisions: "id",
  memories: "id",
  audit_logs: "id",
  sessions: "id",
  rate_limits: "key",
  _migrations: "version",
};

export interface ForeignKey {
  table: DataTable;
  column: string;
  refTable: DataTable;
  refColumn: string;
  /** When true, the child row must have the same user_id as the parent. */
  sameUser?: boolean;
}

export const FOREIGN_KEYS: ForeignKey[] = [
  { table: "sessions", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "user_settings", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "conversations", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "messages", column: "conversation_id", refTable: "conversations", refColumn: "id", sameUser: true },
  { table: "messages", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "projects", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "project_files", column: "project_id", refTable: "projects", refColumn: "id", sameUser: true },
  { table: "project_files", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "agent_executions", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "memories", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "intention_threads", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "intention_steps", column: "thread_id", refTable: "intention_threads", refColumn: "id", sameUser: true },
  { table: "intention_steps", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "tool_executions", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "providers", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "provider_metrics", column: "user_id", refTable: "users", refColumn: "id" },
  { table: "routing_decisions", column: "user_id", refTable: "users", refColumn: "id" },
];

export type Row = Record<string, unknown>;
export type TableRows = Record<string, Row[]>;

export interface DataExport {
  formatVersion: 1;
  app: "ORVYX";
  exportedAt: string;
  sourceEngine: string;
  tables: TableRows;
  counts: Record<string, number>;
  checksums: Record<string, string>;
}

function normalizeValue(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  return JSON.stringify(value);
}

function normalizeRow(row: Row): Row {
  const result: Row = {};
  for (const key of Object.keys(row).sort()) result[key] = normalizeValue(row[key]);
  return result;
}

function normalizeRows(rows: Row[], primaryKey: string): Row[] {
  return rows
    .map(normalizeRow)
    .sort((a, b) => String(a[primaryKey] ?? "").localeCompare(String(b[primaryKey] ?? "")));
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
    .join(",")}}`;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function tableChecksum(rows: Row[], primaryKey: string): Promise<string> {
  return sha256Hex(canonicalJson(normalizeRows(rows, primaryKey)));
}

export async function buildDataExport(inputTables: TableRows, sourceEngine: string): Promise<DataExport> {
  const tables: TableRows = {};
  const counts: Record<string, number> = {};
  const checksums: Record<string, string> = {};
  for (const table of ALL_TABLES) {
    const primaryKey = TABLE_PRIMARY_KEYS[table];
    const rows = normalizeRows(inputTables[table] ?? [], primaryKey);
    tables[table] = rows;
    counts[table] = rows.length;
    checksums[table] = await tableChecksum(rows, primaryKey);
  }
  return {
    formatVersion: 1,
    app: "ORVYX",
    exportedAt: new Date().toISOString(),
    sourceEngine,
    tables,
    counts,
    checksums,
  };
}

export async function exportDatabase(db: Db): Promise<DataExport> {
  const input: TableRows = {};
  for (const table of ALL_TABLES) {
    const primaryKey = TABLE_PRIMARY_KEYS[table];
    input[table] = await db.all<Row>(`SELECT * FROM ${table} ORDER BY ${primaryKey} ASC`);
  }
  return buildDataExport(input, db.kind);
}

export async function validateExport(data: unknown): Promise<{ ok: boolean; issues: string[] }> {
  const issues: string[] = [];
  const candidate = data as Partial<DataExport> | null;
  if (!candidate || typeof candidate !== "object") return { ok: false, issues: ["Arquivo de exportação inválido."] };
  if (candidate.formatVersion !== 1) issues.push("formatVersion não suportado.");
  if (candidate.app !== "ORVYX") issues.push("Arquivo não pertence à ORVYX.");
  if (!candidate.tables || typeof candidate.tables !== "object") {
    issues.push("Tabelas ausentes.");
    return { ok: false, issues };
  }
  for (const table of ALL_TABLES) {
    const rows = (candidate.tables as TableRows)[table];
    if (!Array.isArray(rows)) {
      issues.push(`Tabela ausente: ${table}.`);
      continue;
    }
    if (candidate.counts && candidate.counts[table] !== rows.length) {
      issues.push(`Contagem divergente na origem: ${table}.`);
    }
    const checksum = await tableChecksum(rows, TABLE_PRIMARY_KEYS[table]);
    if (candidate.checksums && candidate.checksums[table] !== checksum) {
      issues.push(`Checksum divergente na origem: ${table}.`);
    }
  }
  return { ok: issues.length === 0, issues };
}

/** Checks foreign keys and cross-table user ownership without a database. */
export function validateReferentialIntegrity(tables: TableRows): string[] {
  const violations: string[] = [];
  for (const fk of FOREIGN_KEYS) {
    const parents = new Map<string, Row>();
    for (const row of tables[fk.refTable] ?? []) parents.set(String(row[fk.refColumn]), row);
    for (const row of tables[fk.table] ?? []) {
      const value = row[fk.column];
      if (value === null || value === undefined) continue;
      const parent = parents.get(String(value));
      if (!parent) {
        violations.push(`${fk.table}.${fk.column}=${String(value)} sem registro em ${fk.refTable}`);
        continue;
      }
      if (fk.sameUser && row.user_id !== undefined && parent.user_id !== undefined && row.user_id !== parent.user_id) {
        violations.push(`${fk.table}.${String(row[TABLE_PRIMARY_KEYS[fk.table]])} pertence a outro usuário que ${fk.refTable}`);
      }
    }
  }
  return violations;
}

/** Target verification for exports and restores. */
export async function verifyTargetData(client: PgQueryable, data: DataExport): Promise<{ ok: boolean; issues: string[]; counts: Record<string, number> }> {
  const issues: string[] = [];
  const counts: Record<string, number> = {};
  const targetTables: TableRows = {};
  for (const table of DATA_TABLES) {
    const primaryKey = TABLE_PRIMARY_KEYS[table];
    const result = await client.query(`SELECT * FROM ${table} ORDER BY ${primaryKey} ASC`);
    const rows = normalizeRows(result.rows, primaryKey);
    targetTables[table] = rows;
    counts[table] = rows.length;
    if (rows.length !== (data.counts[table] ?? 0)) issues.push(`Contagem divergente em ${table}: ${rows.length} != ${data.counts[table] ?? 0}`);
    const checksum = await tableChecksum(rows, primaryKey);
    if (checksum !== data.checksums[table]) issues.push(`Checksum divergente em ${table}.`);
  }
  issues.push(...validateReferentialIntegrity(targetTables));
  return { ok: issues.length === 0, issues, counts };
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function assertIdentifier(value: string): string {
  if (!IDENTIFIER.test(value)) throw new Error(`Identificador inválido: ${value}`);
  return value;
}

export interface ImportReport {
  imported: Record<string, number>;
  counts: Record<string, number>;
  verified: boolean;
}

/**
 * Imports an export into an empty PostgreSQL schema inside ONE transaction.
 * On any error the transaction is rolled back; existing data is never deleted.
 */
export async function importData(client: PgQueryable, data: DataExport, options: { batchSize?: number } = {}): Promise<ImportReport> {
  const validation = await validateExport(data);
  if (!validation.ok) throw new Error(`EXPORT_INVALID: ${validation.issues.join("; ")}`);
  const sourceIntegrity = validateReferentialIntegrity(data.tables);
  if (sourceIntegrity.length) throw new Error(`SOURCE_INTEGRITY_FAILED: ${sourceIntegrity.slice(0, 5).join("; ")}`);

  const batchSize = Math.max(1, options.batchSize ?? 100);
  const imported: Record<string, number> = {};
  let began = false;
  try {
    await client.query("BEGIN");
    began = true;
    for (const table of DATA_TABLES) {
      const rows = normalizeRows(data.tables[table] ?? [], TABLE_PRIMARY_KEYS[table]);
      if (!rows.length) {
        imported[table] = 0;
        continue;
      }
      const primaryKey = TABLE_PRIMARY_KEYS[table];
      const existing = await client.query(`SELECT count(*)::int AS count FROM ${table}`);
      if (Number(existing.rows[0]?.count ?? 0) !== 0) throw new Error(`TARGET_NOT_EMPTY:${table}`);
      const columns = Object.keys(rows[0]).sort();
      if (!columns.includes(primaryKey)) throw new Error(`PRIMARY_KEY_MISSING:${table}`);
      for (const column of columns) assertIdentifier(column);
      for (const row of rows) {
        for (const column of columns) {
          if (!(column in row)) throw new Error(`COLUMN_MISSING:${table}.${column}`);
        }
      }
      for (let start = 0; start < rows.length; start += batchSize) {
        const batch = rows.slice(start, start + batchSize);
        const params: unknown[] = [];
        const valuesSql: string[] = [];
        for (const row of batch) {
          const placeholders = columns.map((column) => {
            params.push(row[column]);
            return `$${params.length}`;
          });
          valuesSql.push(`(${placeholders.join(", ")})`);
        }
        await client.query(
          `INSERT INTO ${assertIdentifier(table)} (${columns.map(assertIdentifier).join(", ")}) VALUES ${valuesSql.join(", ")}`,
          params,
        );
      }
      imported[table] = rows.length;
    }

    const counts: Record<string, number> = {};
    for (const table of DATA_TABLES) {
      const result = await client.query(`SELECT count(*)::int AS count FROM ${table}`);
      const count = Number(result.rows[0]?.count ?? 0);
      counts[table] = count;
      if (count !== (data.counts[table] ?? 0)) throw new Error(`COUNT_MISMATCH:${table}`);
    }
    const verification = await verifyTargetData(client, data);
    if (!verification.ok) throw new Error(`TARGET_INTEGRITY_FAILED: ${verification.issues.slice(0, 5).join("; ")}`);
    await client.query("COMMIT");
    began = false;
    return { imported, counts, verified: true };
  } catch (error) {
    if (began) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The original error is more useful than a rollback failure.
      }
    }
    throw error;
  }
}
