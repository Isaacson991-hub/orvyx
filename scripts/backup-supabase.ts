/**
 * Backup lógico independente do Supabase: exporta todas as tabelas para JSON
 * com contagens e SHA-256 por tabela, sem depender do plano de backups do
 * Supabase. Uso: npm run db:backup:supabase [-- --out backups/arquivo.json]
 * Requer SUPABASE_DB_URL no ambiente do servidor. O arquivo contém dados da
 * aplicação (inclusive hashes e chaves criptografadas): guarde em local seguro.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createSupabaseDb, supabaseConnectionString } from "../database/postgres";
import { ALL_TABLES, exportDatabase } from "../database/transfer";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return undefined;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
}

async function main() {
  if (!supabaseConnectionString()) throw new Error("SUPABASE_DB_URL não definido.");
  const out = path.resolve(argValue("--out") || `backups/orvyx-supabase-${stamp()}.json`);
  const db = await createSupabaseDb();
  try {
    const data = await exportDatabase(db);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
    const hash = createHash("sha256").update(readFileSync(out)).digest("hex");
    const rows = Object.values(data.counts).reduce((sum, n) => sum + n, 0);
    console.log(`Backup Supabase criado: ${out}`);
    console.log(`Tabelas: ${ALL_TABLES.length}; linhas: ${rows}; SHA-256 do arquivo: ${hash}`);
    console.log("Guarde o arquivo em local seguro. Restauração: npm run db:migrate:supabase -- --input <arquivo> --apply (destino vazio).");
  } finally {
    await db.close?.();
  }
}

main().catch((error) => {
  console.error("Falha no backup Supabase:", error instanceof Error ? error.message : error);
  process.exit(1);
});
