/**
 * Migra uma exportação da ORVYX (D1/SQLite ou backup Supabase) para um banco
 * Supabase PostgreSQL VAZIO, em uma única transação, com verificação de
 * contagens, checksums e chaves estrangeiras. Em qualquer erro há ROLLBACK.
 *
 * Uso:
 *   npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json          # simulação (sem escrever)
 *   npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json --apply  # aplica no Supabase
 *   npm run db:migrate:supabase -- --input backups/orvyx-backup.json --verify-only
 *
 * Requer SUPABASE_DB_URL no ambiente (servidor; nunca NEXT_PUBLIC_*).
 * O D1 antigo não é alterado nem apagado por este script.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { createPostgresDb, runMigrations, latestSchemaVersionFor } from "../database";
import { normalizeSupabaseConnectionString, supabaseConnectionString, supabaseTlsOptions } from "../database/postgres";
import { ALL_TABLES, importData, validateExport, validateReferentialIntegrity, verifyTargetData, type DataExport } from "../database/transfer";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return undefined;
}

async function main() {
  const input = argValue("--input");
  if (!input) throw new Error("Informe --input <arquivo-de-exportacao.json>.");
  const apply = process.argv.includes("--apply");
  const verifyOnly = process.argv.includes("--verify-only");
  const connectionString = supabaseConnectionString();
  if (!connectionString) throw new Error("SUPABASE_DB_URL não definido. Configure o segredo no servidor e tente novamente.");

  const raw = JSON.parse(readFileSync(path.resolve(input), "utf8")) as DataExport;
  const validation = await validateExport(raw);
  if (!validation.ok) throw new Error(`Exportação inválida: ${validation.issues.slice(0, 5).join("; ")}`);
  const sourceIntegrity = validateReferentialIntegrity(raw.tables);
  if (sourceIntegrity.length) throw new Error(`Integridade da origem falhou: ${sourceIntegrity.slice(0, 5).join("; ")}`);
  const totalRows = Object.values(raw.counts).reduce((sum, count) => sum + count, 0);
  console.log(`Exportação válida: ${path.resolve(input)}; origem=${raw.sourceEngine}; tabelas=${ALL_TABLES.length}; linhas=${totalRows}`);

  const pool = new Pool({
    connectionString: normalizeSupabaseConnectionString(connectionString),
    ssl: supabaseTlsOptions(),
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    application_name: "orvyx-migrate",
    allowExitOnIdle: true,
  });
  const client = await pool.connect();
  try {
    const db = createPostgresDb(pool);
    if (apply) {
      await runMigrations(db);
    }
    const versions = await client
      .query("SELECT version FROM _migrations ORDER BY version")
      .then((result): number[] => result.rows.map((row) => Number(row.version)))
      .catch((): number[] => []);
    const expected = latestSchemaVersionFor("supabase");
    console.log(`Schema Supabase atual: ${versions.length ? versions[versions.length - 1] : 0} (esperado: ${expected})`);
    if (!versions.includes(expected)) {
      if (apply) throw new Error("Migrações do Supabase não foram aplicadas corretamente.");
      console.log("AVISO: schema ainda não migrado. Rode com --apply em um banco de teste para aplicar as migrações antes da importação.");
    }

    if (verifyOnly) {
      const verification = await verifyTargetData(client, raw);
      console.log(verification.ok ? "Verificação do destino: OK (contagens, checksums e integridade referencial)." : `Verificação do destino falhou: ${verification.issues.join("; ")}`);
      console.log(`Contagens no destino: ${JSON.stringify(verification.counts)}`);
      if (!verification.ok) process.exitCode = 1;
      return;
    }

    if (!apply) {
      console.log("SIMULAÇÃO (dry-run): nenhum dado foi escrito. Use --apply em um banco de teste vazio.");
      console.log("Ordem de importação:", ALL_TABLES.join(" → "));
      return;
    }

    const report = await importData(client, raw);
    console.log("Migração aplicada e confirmada em transação única.");
    console.log(`Tabelas importadas: ${Object.keys(report.imported).length}; linhas: ${Object.values(report.imported).reduce((sum, n) => sum + n, 0)}`);
    console.log("Contagens verificadas:", JSON.stringify(report.counts));
    console.log("Integridade: contagens, checksums SHA-256 e chaves estrangeiras conferem.");
    console.log("Rollback em caso de erro: automático (ROLLBACK). O D1 permanece intacto até a transição autorizada.");
  } catch (error) {
    console.error("Falha na migração (nenhum dado foi confirmado):", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error("Falha na migração:", error instanceof Error ? error.message : error);
  process.exit(1);
});
