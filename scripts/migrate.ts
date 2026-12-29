/**
 * Aplica as migrações pendentes no banco configurado e mostra o estado.
 * Uso: npm run db:migrate
 */
import { ensureMigrated, getSchemaStatus } from "../database";

async function main() {
  await ensureMigrated();
  const status = await getSchemaStatus();
  const db = await ensureMigrated();
  const tables =
    db.kind === "supabase"
      ? await db.all<{ name: string }>(
          "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
        )
      : await db.all<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        );
  console.log(`ORVYX · banco: ${status.engine}`);
  console.log(`Migração atual: ${status.current} (mais recente: ${status.latest})`);
  console.log(`Tabelas (${tables.length}): ${tables.map((t) => t.name).join(", ")}`);
  await db.close?.();
}

main().catch((error) => {
  console.error("Falha ao migrar o banco:", error instanceof Error ? error.message : error);
  process.exit(1);
});
