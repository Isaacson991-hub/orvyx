import { createD1Db, D1DatabaseLike } from "./d1";
import { LATEST_SCHEMA_VERSION, migrations } from "./migrations";
import { createPostgresDb, createSupabaseDb, DatabaseError, supabaseConnectionString } from "./postgres";
import { LATEST_POSTGRES_SCHEMA_VERSION, postgresMigrations, type PostgresMigration } from "./postgres-migrations";
import { createSqliteDb } from "./sqlite";
import { Db, nowIso } from "./types";

interface OrvyxGlobals {
  __orvyxDb?: Promise<Db>;
  __orvyxMigrated?: Promise<void>;
  __orvyxDbPath?: string;
  __orvyxDbKey?: string;
}

const g = globalThis as unknown as OrvyxGlobals;

export function defaultDbPath(): string {
  return process.env.ORVYX_DB_PATH || "./data/orvyx.db";
}

export function migrationsFor(kind: Db["kind"]): { version: number; name: string; statements: string[] }[] {
  return kind === "supabase" ? postgresMigrations : migrations;
}

export function latestSchemaVersionFor(kind: Db["kind"]): number {
  return kind === "supabase" ? LATEST_POSTGRES_SCHEMA_VERSION : LATEST_SCHEMA_VERSION;
}

export function databaseEngineLabel(kind: Db["kind"]): string {
  if (kind === "supabase") return "Supabase PostgreSQL";
  if (kind === "d1") return "Cloudflare D1";
  return "SQLite local";
}

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseConnectionString());
}

async function resolveD1(): Promise<D1DatabaseLike | null> {
  if (process.env.ORVYX_DB === "sqlite" || process.env.ORVYX_DB === "supabase" || process.env.ORVYX_DISABLE_D1 === "1") return null;
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext?: (opts?: { async?: boolean }) => Promise<{ env?: Record<string, unknown> }> | { env?: Record<string, unknown> };
    };
    if (typeof mod.getCloudflareContext !== "function") return null;
    // Next 16 / OpenNext exposes an async context accessor.
    const ctx = await mod.getCloudflareContext({ async: true });
    const env = ctx?.env;
    const binding = env?.DB as D1DatabaseLike | undefined;
    if (binding && typeof binding.prepare === "function") return binding;
  } catch {
    // Fora do runtime Cloudflare (next dev, testes, build): usa SQLite local.
  }
  return null;
}

function adapterKey(): string {
  const mode = process.env.ORVYX_DB || "auto";
  const supabase = supabaseConnectionString() ? "supabase" : "no-supabase";
  return `${mode}|${supabase}|${defaultDbPath()}`;
}

async function createAdapter(): Promise<Db> {
  const mode = process.env.ORVYX_DB;
  // Supabase is the primary persistence when configured. Explicit ORVYX_DB=supabase
  // fails clearly instead of silently falling back to local data.
  if (mode === "supabase" || (mode !== "sqlite" && mode !== "d1" && supabaseConnectionString())) {
    return createSupabaseDb();
  }
  if (mode === "d1") {
    // Explicit D1 mode must not silently write to SQLite or Supabase.
    const d1 = await resolveD1();
    if (!d1) throw new DatabaseError("D1_UNAVAILABLE");
    return createD1Db(d1);
  }
  if (mode !== "sqlite") {
    const d1 = await resolveD1();
    if (d1) return createD1Db(d1);
  }
  return createSqliteDb(defaultDbPath());
}

/** Returns the process-wide adapter, creating it on first use. */
export async function getDatabase(): Promise<Db> {
  const key = adapterKey();
  if (!g.__orvyxDb || g.__orvyxDbKey !== key) {
    if (g.__orvyxDb) {
      try {
        await (await g.__orvyxDb).close?.();
      } catch {
        // Ignore close errors while switching adapters.
      }
    }
    g.__orvyxDb = createAdapter();
    g.__orvyxDbPath = defaultDbPath();
    g.__orvyxDbKey = key;
    g.__orvyxMigrated = undefined;
  }
  return g.__orvyxDb;
}

/** Applies pending migrations for the adapter engine (exported for tests/scripts). */
export async function runMigrations(db: Db): Promise<void> {
  await db.execStatements([
    `CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`,
  ]);
  const rows = await db.all<{ version: number }>("SELECT version FROM _migrations ORDER BY version");
  const applied = new Set(rows.map((row) => Number(row.version)));
  for (const migration of migrationsFor(db.kind)) {
    if (applied.has(migration.version)) continue;
    await db.execStatements(migration.statements);
    await db.run("INSERT INTO _migrations (version, name, applied_at) VALUES (?, ?, ?)", [
      migration.version,
      migration.name,
      nowIso(),
    ]);
  }
}

/** Applies pending migrations once per process. */
export async function ensureMigrated(): Promise<Db> {
  const db = await getDatabase();
  if (!g.__orvyxMigrated) {
    g.__orvyxMigrated = runMigrations(db).catch((error) => {
      g.__orvyxMigrated = undefined;
      throw error;
    });
  }
  await g.__orvyxMigrated;
  return db;
}

export async function getSchemaStatus(): Promise<{ current: number; latest: number; engine: string }> {
  const db = await ensureMigrated();
  const rows = await db.all<{ version: number }>("SELECT version FROM _migrations ORDER BY version");
  return {
    current: rows.length ? Number(rows[rows.length - 1].version) : 0,
    latest: latestSchemaVersionFor(db.kind),
    engine: databaseEngineLabel(db.kind),
  };
}

/** Test helper: injects a prepared adapter (for example PostgreSQL/PGlite) without touching the network. */
export function setDatabaseForTests(db: Db): void {
  g.__orvyxDb = Promise.resolve(db);
  g.__orvyxDbPath = "test";
  g.__orvyxDbKey = adapterKey();
  g.__orvyxMigrated = undefined;
}

/** Test helper: closes and forgets the cached adapter. */
export async function resetDatabaseForTests(): Promise<void> {
  if (g.__orvyxDb) {
    try {
      const db = await g.__orvyxDb;
      await db.close?.();
    } catch {
      // ignore close errors in tests
    }
  }
  g.__orvyxDb = undefined;
  g.__orvyxMigrated = undefined;
  g.__orvyxDbPath = undefined;
  g.__orvyxDbKey = undefined;
}

export { createPostgresDb, LATEST_POSTGRES_SCHEMA_VERSION, postgresMigrations };
export type { PostgresMigration };
export type { Db } from "./types";
