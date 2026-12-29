/**
 * Gera os arquivos SQL versionados em supabase/migrations/ a partir da fonte
 * única em database/postgres-migrations.ts.
 * Uso: npm run db:supabase:sql
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { postgresMigrations } from "../database/postgres-migrations";

function main() {
  const dir = path.resolve("supabase/migrations");
  mkdirSync(dir, { recursive: true });
  for (const migration of postgresMigrations) {
    const file = `${String(migration.version).padStart(4, "0")}_${migration.name}.sql`;
    const header = `-- ORVYX — migração PostgreSQL/Supabase ${migration.version}: ${migration.name}\n-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.\n-- Não edite manualmente.\n\n`;
    writeFileSync(path.join(dir, file), `${header}${migration.statements.map((statement) => `${statement};`).join("\n\n")}\n`);
    console.log(`Gerado: supabase/migrations/${file}`);
  }
}

main();
