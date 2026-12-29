/**
 * Exporta todos os dados da ORVYX para um JSON verificável (contagens + SHA-256
 * por tabela). Fontes:
 *  - SQLite local (testes/exportação local): --source sqlite [--db-path ./data/orvyx.db]
 *  - Cloudflare D1 remoto (API oficial): --source d1
 *    Requer CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_D1_DATABASE_ID.
 *
 * Uso: npm run db:export:d1 -- --source sqlite --db-path ./data/orvyx.db --out backups/export.json
 * O arquivo contém dados da aplicação (inclusive hashes e chaves criptografadas).
 * Guarde-o em local seguro e nunca o comite.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createSqliteDb } from "../database/sqlite";
import { ALL_TABLES, TABLE_PRIMARY_KEYS, buildDataExport, type DataExport, type Row } from "../database/transfer";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return undefined;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
}

interface D1Response {
  success?: boolean;
  result?: { results?: Row[]; success?: boolean }[];
  errors?: { message?: string }[];
}

async function d1Query(accountId: string, databaseId: string, token: string, sql: string): Promise<Row[]> {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  const payload = (await response.json().catch(() => ({}))) as D1Response;
  if (!response.ok || payload.success === false) {
    const message = payload.errors?.[0]?.message || `HTTP ${response.status}`;
    throw new Error(`Falha na consulta D1: ${message}`);
  }
  return payload.result?.[0]?.results ?? [];
}

async function exportD1(): Promise<DataExport> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
  if (!token || !accountId || !databaseId) {
    throw new Error("Defina CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_D1_DATABASE_ID no ambiente (nunca no repositório).");
  }
  const tables: Record<string, Row[]> = {};
  for (const table of ALL_TABLES) {
    const primaryKey = TABLE_PRIMARY_KEYS[table];
    const rows: Row[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const page = await d1Query(
        accountId,
        databaseId,
        token,
        `SELECT * FROM ${table} ORDER BY ${primaryKey} ASC LIMIT ${pageSize} OFFSET ${offset}`,
      );
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    tables[table] = rows;
    console.log(`D1 ${table}: ${rows.length} linha(s)`);
  }
  return buildDataExport(tables, "d1");
}

async function exportSqlite(dbPath: string): Promise<DataExport> {
  const fs = process.getBuiltinModule("node:fs") as { existsSync(p: string): boolean };
  if (dbPath !== ":memory:" && !fs.existsSync(dbPath)) throw new Error(`Banco SQLite não encontrado: ${dbPath}`);
  const source = createSqliteDb(dbPath);
  try {
    // Reaproveita exportDatabase via import dinâmico para manter uma única implementação.
    const { exportDatabase } = await import("../database/transfer");
    return await exportDatabase(source);
  } finally {
    source.close?.();
  }
}

async function main() {
  const source = (argValue("--source") || "sqlite").toLowerCase();
  const out = path.resolve(argValue("--out") || `backups/orvyx-d1-export-${stamp()}.json`);
  let data: DataExport;
  if (source === "d1") {
    data = await exportD1();
  } else if (source === "sqlite") {
    const dbPath = argValue("--db-path") || process.env.ORVYX_DB_PATH || "./data/orvyx.db";
    data = await exportSqlite(dbPath);
  } else {
    throw new Error("Fonte inválida. Use --source sqlite ou --source d1.");
  }

  mkdirSync(path.dirname(out), { recursive: true });
  const content = `${JSON.stringify(data, null, 2)}\n`;
  writeFileSync(out, content);
  const fileHash = createHash("sha256").update(readFileSync(out)).digest("hex");
  const rows = Object.values(data.counts).reduce((sum, count) => sum + count, 0);
  console.log(`Exportação criada: ${out}`);
  console.log(`Origem: ${data.sourceEngine}; tabelas: ${ALL_TABLES.length}; linhas: ${rows}`);
  console.log(`SHA-256 do arquivo: ${fileHash}`);
  console.log("Arquivo com dados da aplicação: guarde em local seguro e não comite.");
}

main().catch((error) => {
  console.error("Falha na exportação:", error instanceof Error ? error.message : error);
  process.exit(1);
});
