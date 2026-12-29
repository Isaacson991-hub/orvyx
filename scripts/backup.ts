/**
 * Gera um backup consistente do banco SQLite local usando VACUUM INTO.
 * Uso: npm run db:backup [-- --out backups/meu-backup.db]
 * O backup não inclui segredos além do que já está no banco (chaves de provedores ficam criptografadas).
 */
import { ensureMigrated, getDatabase } from "../database";

type SqliteModule = {
  DatabaseSync: new (path: string) => { exec(sql: string): void; close(): void };
};

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return undefined;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
}

async function main() {
  const source = process.env.ORVYX_DB_PATH || "./data/orvyx.db";
  if (source === ":memory:") throw new Error("Banco em memória não pode ser copiado. Defina ORVYX_DB_PATH para um arquivo.");
  if (process.env.ORVYX_DB === "d1") throw new Error("Backup local não se aplica ao D1. Use npm run db:export:d1 -- --source d1.");
  if (process.env.ORVYX_DB === "supabase" || (process.env.SUPABASE_DB_URL && process.env.ORVYX_DB !== "sqlite")) {
    throw new Error("Backup SQLite local não se aplica ao Supabase. Use npm run db:backup:supabase ou pg_dump com SUPABASE_DB_URL.");
  }

  await ensureMigrated();
  await getDatabase();
  const fs = process.getBuiltinModule("node:fs") as { mkdirSync(p: string, o: { recursive: boolean }): void; statSync(p: string): { size: number } };
  const path = process.getBuiltinModule("node:path") as { dirname(p: string): string; resolve(p: string): string };
  const target = path.resolve(argValue("--out") || `backups/orvyx-${stamp()}.db`);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });

  const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as SqliteModule;
  const db = new DatabaseSync(path.resolve(source));
  try {
    db.exec("PRAGMA wal_checkpoint(FULL);");
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}';`);
  } finally {
    db.close();
  }
  const size = fs.statSync(target).size;
  console.log(`Backup criado: ${target} (${(size / 1024).toFixed(1)} KB)`);
  console.log("Guarde o arquivo em local seguro: ele contém os dados da aplicação.");
}

main().catch((error) => {
  console.error("Falha no backup:", error instanceof Error ? error.message : error);
  process.exit(1);
});
