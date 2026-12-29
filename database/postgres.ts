import { SUPABASE_ROOT_CA_2021 } from "./supabase-ca";
import { normalizeParams, type Db, type RunResult } from "./types";

/**
 * PostgreSQL / Supabase adapter.
 *
 * Domain code uses the same SQL contract as SQLite/D1. This adapter translates
 * the small SQLite-compatible subset used by ORVYX (`?` placeholders and
 * `INSERT OR IGNORE`) to PostgreSQL and keeps all connection details on the
 * server. The service-role/DB connection string is never exposed to the client.
 */

export interface PgResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
  affectedRows?: number;
}

export interface PgQueryable {
  query(sql: string, params?: unknown[]): Promise<PgResult>;
}

export interface PgClientLike extends PgQueryable {
  release?(): void;
}

export interface PgPoolLike extends PgQueryable {
  connect?(): Promise<PgClientLike>;
  end?(): Promise<void>;
  on?(event: "error", listener: (error: unknown) => void): unknown;
}

export class DatabaseError extends Error {
  readonly code: string;
  readonly pgCode?: string;

  constructor(code: string, pgCode?: string) {
    super(code);
    this.name = "DatabaseError";
    this.code = code;
    this.pgCode = pgCode;
  }
}

const CONNECTION_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "ETIMEDOUT",
  "28P01",
  "28000",
  "3D000",
  "57P03",
  "53300",
  "08000",
  "08003",
  "08006",
]);

function looksLikeConnectionError(error: { code?: string; message?: string }): boolean {
  if (typeof error.code === "string" && CONNECTION_ERROR_CODES.has(error.code)) return true;
  const message = error.message ?? "";
  return /connection terminated|connection timeout|timeout expired|connect ECONN|password authentication failed|no pg_hba|getaddrinfo/i.test(message);
}

/** Converts driver errors to stable, non-sensitive ORVYX error codes. */
export function mapPostgresError(error: unknown): DatabaseError {
  if (error instanceof DatabaseError) return error;
  const candidate = (error ?? {}) as { code?: string; message?: string };
  const pgCode = typeof candidate.code === "string" ? candidate.code : undefined;
  if (looksLikeConnectionError(candidate)) return new DatabaseError("DATABASE_UNAVAILABLE", pgCode);
  switch (pgCode) {
    case "23505":
      return new DatabaseError("DATABASE_CONFLICT", pgCode);
    case "23503":
      return new DatabaseError("DATABASE_FOREIGN_KEY", pgCode);
    case "23514":
    case "23502":
    case "22P02":
    case "22001":
      return new DatabaseError("DATABASE_CONSTRAINT", pgCode);
    case "42501":
      return new DatabaseError("DATABASE_PERMISSION", pgCode);
    default:
      return new DatabaseError("DATABASE_ERROR", pgCode);
  }
}

/**
 * Translates the SQLite-compatible SQL used by ORVYX to PostgreSQL:
 * - `?` placeholders become `$1`, `$2`, ... outside quoted strings;
 * - `INSERT OR IGNORE INTO ...` becomes `INSERT INTO ... ON CONFLICT DO NOTHING`.
 * Everything else (ON CONFLICT ... DO UPDATE, RETURNING-free DML, subqueries
 * with aliases) is already valid PostgreSQL.
 */
export function translateSqlToPostgres(sql: string): string {
  const insertOrIgnore = /\bINSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql);
  let source = sql.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, "INSERT INTO");
  if (insertOrIgnore) source = source.replace(/;\s*$/, "");

  let result = "";
  let index = 1;
  let inQuote = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === "'") {
      result += char;
      if (inQuote && source[i + 1] === "'") {
        result += source[i + 1];
        i++;
      } else {
        inQuote = !inQuote;
      }
      continue;
    }
    if (char === "?" && !inQuote) {
      result += `$${index++}`;
      continue;
    }
    result += char;
  }
  if (insertOrIgnore) result = `${result.trimEnd()} ON CONFLICT DO NOTHING`;
  return result;
}

async function runSafely<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapPostgresError(error);
  }
}

function changesOf(result: PgResult): number {
  if (typeof result.rowCount === "number") return result.rowCount;
  if (typeof result.affectedRows === "number") return result.affectedRows;
  return 0;
}

/** Builds a Db adapter over a pg Pool/Client-like object (or PGlite in tests). */
export function createPostgresDb(pool: PgPoolLike): Db {
  return {
    kind: "supabase",
    async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await runSafely<PgResult>(() => pool.query(translateSqlToPostgres(sql), normalizeParams(params)));
      return result.rows as T[];
    },
    async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const rows = await this.all<T>(sql, params);
      return rows[0];
    },
    async run(sql: string, params: unknown[] = []): Promise<RunResult> {
      const result = await runSafely<PgResult>(() => pool.query(translateSqlToPostgres(sql), normalizeParams(params)));
      return { changes: changesOf(result) };
    },
    async execStatements(statements: string[]): Promise<void> {
      if (!statements.length) return;
      const client: PgQueryable & { release?(): void } = pool.connect ? await runSafely<PgClientLike>(() => pool.connect!()) : pool;
      let began = false;
      try {
        await client.query("BEGIN");
        began = true;
        for (const statement of statements) {
          await client.query(statement);
        }
        await client.query("COMMIT");
        began = false;
      } catch (error) {
        if (began) {
          try {
            await client.query("ROLLBACK");
          } catch {
            // Keep the original error; rollback failure does not hide it.
          }
        }
        throw mapPostgresError(error);
      } finally {
        client.release?.();
      }
    },
    async close(): Promise<void> {
      if (pool.end) await pool.end().catch(() => undefined);
    },
  };
}

/** Reads the server-only connection string. Never use a NEXT_PUBLIC_* variable. */
export function supabaseConnectionString(): string | null {
  const value = process.env.SUPABASE_DB_URL?.trim() || process.env.DATABASE_URL?.trim();
  return value || null;
}

export interface SupabaseDbOptions {
  connectionString?: string;
  max?: number;
}

/**
 * TLS options for Supabase PostgreSQL. Verifies the server certificate and
 * hostname against Supabase Root 2021 CA by default. SUPABASE_CA_CERT can
 * override the trust anchor (PEM). SUPABASE_DB_SSL_REJECT_UNAUTHORIZED=0 is
 * only for controlled local tests.
 */
export function supabaseTlsOptions(): { rejectUnauthorized: boolean; ca: string } {
  const rejectUnauthorized = process.env.SUPABASE_DB_SSL_REJECT_UNAUTHORIZED !== "0";
  const ca = process.env.SUPABASE_CA_CERT?.replace(/\\n/g, "\n").trim() || SUPABASE_ROOT_CA_2021;
  return { rejectUnauthorized, ca };
}

/** Removes libpq TLS URL parameters so `pg` keeps the explicit TLS config. */
export function normalizeSupabaseConnectionString(connectionString: string): string {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new DatabaseError("DATABASE_CONFIG_INVALID");
  }
  url.searchParams.delete("sslmode");
  url.searchParams.delete("sslrootcert");
  url.searchParams.delete("sslcrl");
  return url.toString();
}

/**
 * Creates the Supabase PostgreSQL adapter using the transaction/session pooler
 * connection string (`SUPABASE_DB_URL`). TLS certificate verification is on by
 * default; SUPABASE_DB_SSL_REJECT_UNAUTHORIZED=0 exists only for local testing.
 */
export async function createSupabaseDb(options: SupabaseDbOptions = {}): Promise<Db> {
  const connectionString = options.connectionString ?? supabaseConnectionString();
  if (!connectionString) throw new DatabaseError("SUPABASE_DB_URL_MISSING");
  if (!/^postgres(ql)?:\/\//i.test(connectionString)) throw new DatabaseError("DATABASE_CONFIG_INVALID");

  const pgModule = await import("pg");
  const pg = (pgModule.default ?? pgModule) as unknown as {
    Pool: new (config: Record<string, unknown>) => PgPoolLike;
    types?: { setTypeParser(oid: number, parser: (value: string) => unknown): void };
  };
  // COUNT(*) and SUM(...) return bigint/numeric, which pg returns as strings.
  // ORVYX expects numbers, matching the SQLite/D1 adapters.
  pg.types?.setTypeParser(20, (value) => Number(value));
  pg.types?.setTypeParser(1700, (value) => Number(value));

  // Supabase's pooled endpoint uses a private root CA (Supabase Root 2021 CA),
  // not in the public trust store. Trust it explicitly so TLS encryption AND
  // certificate + hostname verification both stay enabled.
  const ssl = supabaseTlsOptions();
  const normalizedUrl = normalizeSupabaseConnectionString(connectionString);
  const max = options.max ?? Math.max(1, Math.min(Number(process.env.SUPABASE_DB_POOL_MAX) || 3, 10));
  const pool = new pg.Pool({
    connectionString: normalizedUrl,
    ssl,
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    application_name: "orvyx",
    allowExitOnIdle: true,
  });
  pool.on?.("error", (error) => {
    const mapped = mapPostgresError(error);
    console.error("[orvyx:db:supabase] pool error:", mapped.code);
  });
  return createPostgresDb(pool);
}
