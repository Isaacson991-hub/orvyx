import { createD1Db, D1DatabaseLike } from "./d1";
import { LATEST_SCHEMA_VERSION, migrations } from "./migrations";
import { createSqliteDb } from "./sqlite";
import { Db, nowIso } from "./types";

interface OrvyxGlobals {
  __orvyxDb?: Promise<Db>;
  __orvyxMigrated?: Promise<void>;
  __orvyxDbPath?: string;
}

const g = globalThis as unknown as OrvyxGlobals;

export function defaultDbPath(): string {
  return process.env.ORVYX_DB_PATH || "./data/orvyx.db";
}

async function resolveD1(): Promise<D1DatabaseLike | null> {
  if (process.env.ORVYX_DB === "sqlite" || process.env.ORVYX_DISABLE_D1 === "1") return null;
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

async function createAdapter(): Promise<Db> {
  const d1 = await resolveD1();
  if (d1) return createD1Db(d1);
  return createSqliteDb(defaultDbPath());
}

/** Returns the process-wide adapter, creating it on first use. */
export async function getDatabase(): Promise<Db> {
  if (!g.__orvyxDb) {
    g.__orvyxDb = createAdapter();
    g.__orvyxDbPath = defaultDbPath();
  }
  return g.__orvyxDb;
}

async function runMigrations(db: Db): Promise<void> {
  await db.execStatements([
    `CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`,
  ]);
  const rows = await db.all<{ version: number }>("SELECT version FROM _migrations ORDER BY version");
  const applied = new Set(rows.map((row) => Number(row.version)));
  for (const migration of migrations) {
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
    latest: LATEST_SCHEMA_VERSION,
    engine: db.kind === "d1" ? "Cloudflare D1" : "SQLite local",
  };
}

/** Test helper: closes and forgets the cached adapter. */
export async function resetDatabaseForTests(): Promise<void> {
  if (g.__orvyxDb) {
    try {
      const db = await g.__orvyxDb;
      db.close?.();
    } catch {
      // ignore close errors in tests
    }
  }
  g.__orvyxDb = undefined;
  g.__orvyxMigrated = undefined;
  g.__orvyxDbPath = undefined;
}

export type { Db } from "./types";
