import type { D1DatabaseLike } from "./d1";
import { ALL_TABLES, TABLE_PRIMARY_KEYS, buildDataExport, type DataExport, type Row, type TableRows } from "./transfer";

/**
 * Temporary D1 export helpers used only during the authorized D1 -> Supabase
 * transition. The ORVYX application itself never uses D1 except through the
 * isolated export endpoint and the explicit ORVYX_DB=d1 transition mode.
 */

const encoder = new TextEncoder();

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return new Uint8Array(digest);
}

/**
 * Checks `Authorization: Bearer <token>` against the server-only export token.
 * Both values are hashed to equal-length buffers before the constant-time
 * comparison, so token length and prefix do not leak through timing.
 */
export async function isD1ExportAuthorized(authorization: string | null, expectedToken: string | undefined): Promise<boolean> {
  const expected = expectedToken?.trim();
  if (!expected || !authorization) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!match) return false;
  const [actualHash, expectedHash] = await Promise.all([sha256Bytes(match[1]), sha256Bytes(expected)]);
  let diff = 0;
  for (let i = 0; i < actualHash.length; i++) diff |= actualHash[i] ^ expectedHash[i];
  return diff === 0;
}

export function isD1ExportTokenConfigured(token: string | undefined): boolean {
  return typeof token === "string" && token.trim().length >= 24;
}

/** Resolves the Cloudflare D1 binding when running inside the authorized runtime. */
export async function resolveD1ExportBinding(): Promise<D1DatabaseLike | null> {
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext?: (opts?: { async?: boolean }) => Promise<{ env?: Record<string, unknown> }> | { env?: Record<string, unknown> };
    };
    if (typeof mod.getCloudflareContext !== "function") return null;
    const ctx = await mod.getCloudflareContext({ async: true });
    const binding = ctx?.env?.DB as D1DatabaseLike | undefined;
    if (binding && typeof binding.prepare === "function") return binding;
  } catch {
    // Outside the Cloudflare runtime there is no binding.
  }
  return null;
}

export class D1SnapshotError extends Error {
  constructor(
    public readonly code: "D1_MISSING_TABLES" | "D1_UNKNOWN_TABLES" | "D1_SNAPSHOT_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "D1SnapshotError";
  }
}

function isInternalTable(name: string): boolean {
  return name.startsWith("sqlite_") || name.startsWith("_cf_") || name.startsWith("d1_");
}

/**
 * Reads every ORVYX table (17 data tables + `_migrations`) in ONE D1 batch.
 *
 * D1 executes a batch in a single transaction, so the rows form a consistent
 * point-in-time snapshot across tables (foreign keys stay valid even while the
 * application keeps receiving writes). The exporter refuses to run if an
 * expected table is missing or if an unknown application table exists, so no
 * table is silently omitted.
 */
export async function exportD1Snapshot(binding: D1DatabaseLike): Promise<DataExport> {
  const listed = await binding
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all<{ name: string }>();
  const existing = new Set((listed.results ?? []).map((row) => String(row.name)));
  const expected = new Set<string>(ALL_TABLES);
  const unknown = [...existing].filter((name) => !expected.has(name) && !isInternalTable(name));
  if (unknown.length) {
    throw new D1SnapshotError("D1_UNKNOWN_TABLES", `Tabelas não reconhecidas no D1: ${unknown.join(", ")}`);
  }
  const missing = ALL_TABLES.filter((table) => !existing.has(table));
  if (missing.length) {
    throw new D1SnapshotError("D1_MISSING_TABLES", `Tabelas ausentes no D1: ${missing.join(", ")}`);
  }

  const statements = ALL_TABLES.map((table) =>
    binding.prepare(`SELECT * FROM ${table} ORDER BY ${TABLE_PRIMARY_KEYS[table]} ASC`),
  );
  const results = (await binding.batch(statements)) as { results?: Row[] }[];
  if (!Array.isArray(results) || results.length !== ALL_TABLES.length) {
    throw new D1SnapshotError("D1_SNAPSHOT_FAILED", "Snapshot D1 retornou quantidade inesperada de resultados.");
  }
  const tables: TableRows = {};
  ALL_TABLES.forEach((table, index) => {
    tables[table] = results[index]?.results ?? [];
  });
  return buildDataExport(tables, "d1");
}
