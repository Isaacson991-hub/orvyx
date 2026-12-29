import { afterAll, describe, expect, it } from "vitest";
import { ensureMigrated, getDatabase, resetDatabaseForTests } from "@/database";
import { migrations } from "@/database/migrations";

type SqliteDb = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: unknown[]): Record<string, unknown> | undefined;
  };
  close(): void;
};

function openSqlite(path: string): SqliteDb {
  const mod = process.getBuiltinModule("node:sqlite") as { DatabaseSync: new (p: string) => SqliteDb };
  return new mod.DatabaseSync(path);
}

describe("migração 2 — universal_intelligence_routing", () => {
  const dbPath = `/tmp/orvyx-migration-test-${process.pid}.db`;

  afterAll(async () => {
    await resetDatabaseForTests();
    const fs = process.getBuiltinModule("node:fs") as { rmSync(p: string, opts: { force: boolean }): void };
    for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true });
  });

  it("é aditiva, atualiza o schema 1 com dados existentes e preserva todas as linhas", async () => {
    const fs = process.getBuiltinModule("node:fs") as { rmSync(p: string, opts: { force: boolean }): void };
    for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true });

    // Cria um banco exatamente na versão 1, com dados reais de usuário, conversa, provedor e memória.
    const old = openSqlite(dbPath);
    const v1 = migrations.find((m) => m.version === 1);
    expect(v1).toBeDefined();
    old.exec("PRAGMA foreign_keys = ON;");
    for (const statement of v1!.statements) old.exec(statement);
    old.exec("CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)");
    old.prepare("INSERT INTO _migrations (version, name, applied_at) VALUES (1, 'initial_schema', '2026-12-22T00:00:00.000Z')").run();
    const now = "2026-12-22T00:00:00.000Z";
    old.prepare("INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES ('u1', 'old@example.com', 'Old User', 'hash', 'user', ?, ?)").run(now, now);
    old.prepare("INSERT INTO user_settings (user_id, theme, accent, reduced_motion, default_provider, memory_enabled, bio, updated_at) VALUES ('u1', 'ivory', 'ice', 1, 'gemini', 1, 'bio antiga', ?)").run(now);
    old.prepare("INSERT INTO conversations (id, user_id, title, provider, created_at, updated_at) VALUES ('c1', 'u1', 'Conversa antiga', 'gemini', ?, ?)").run(now, now);
    old.prepare("INSERT INTO messages (id, conversation_id, user_id, role, content, metadata, created_at) VALUES ('m1', 'c1', 'u1', 'user', 'pergunta antiga', '{}', ?)").run(now);
    old.prepare("INSERT INTO providers (id, user_id, provider, enabled, api_key_encrypted, model, base_url, created_at, updated_at) VALUES ('p1', 'u1', 'gemini', 1, 'v1.old.payload', 'gemini-2.5-flash', 'https://example.invalid', ?, ?)").run(now, now);
    old.prepare("INSERT INTO providers (id, user_id, provider, enabled, api_key_encrypted, model, base_url, created_at, updated_at) VALUES ('p2', 'u1', 'groq', 1, 'v1.old.groq', 'llama-3.3-70b-versatile', 'https://example.invalid', ?, ?)").run(now, now);
    old.prepare("INSERT INTO providers (id, user_id, provider, enabled, api_key_encrypted, model, base_url, created_at, updated_at) VALUES ('p3', 'u1', 'openrouter', 1, 'v1.old.or', 'custom/modelo-valido', 'https://example.invalid', ?, ?)").run(now, now);
    old.prepare("INSERT INTO memories (id, user_id, layer, content, created_at, updated_at) VALUES ('mem1', 'u1', 'long_term', 'memória antiga', ?, ?)").run(now, now);
    old.close();

    process.env.ORVYX_DB = "sqlite";
    process.env.ORVYX_DB_PATH = dbPath;
    await resetDatabaseForTests();
    const db = await ensureMigrated();
    expect(db.kind).toBe("sqlite");

    const versions = await db.all<{ version: number }>("SELECT version FROM _migrations ORDER BY version");
    expect(versions.map((row) => row.version)).toEqual([1, 2, 3, 4]);

    const settings = await db.get<Record<string, unknown>>("SELECT * FROM user_settings WHERE user_id = 'u1'");
    expect(settings).toMatchObject({
      theme: "ivory",
      accent: "ice",
      reduced_motion: 1,
      default_provider: "gemini",
      memory_enabled: 1,
      bio: "bio antiga",
      routing_strategy: "adaptive",
    });

    expect(await db.get<{ name: string }>("SELECT name FROM users WHERE id = 'u1'")).toMatchObject({ name: "Old User" });
    expect(await db.get<{ title: string }>("SELECT title FROM conversations WHERE id = 'c1'")).toMatchObject({ title: "Conversa antiga" });
    expect(await db.get<{ content: string }>("SELECT content FROM messages WHERE id = 'm1'")).toMatchObject({ content: "pergunta antiga" });
    expect(await db.get<{ api_key_encrypted: string }>("SELECT api_key_encrypted FROM providers WHERE id = 'p1'")).toMatchObject({ api_key_encrypted: "v1.old.payload" });
    // Migração 3: Gemini antigo vira o padrão atual; migração 4: Groq aposentado vira o modelo válido.
    expect(await db.get<{ model: string }>("SELECT model FROM providers WHERE id = 'p1'")).toMatchObject({ model: "gemini-3.5-flash-lite" });
    expect(await db.get<{ model: string }>("SELECT model FROM providers WHERE id = 'p2'")).toMatchObject({ model: "openai/gpt-oss-120b" });
    // Modelo personalizado válido de outro provedor é preservado.
    expect(await db.get<{ model: string }>("SELECT model FROM providers WHERE id = 'p3'")).toMatchObject({ model: "custom/modelo-valido" });
    // Nova coluna de tipo de erro existe e começa vazia.
    expect(await db.get<{ last_error_kind: string | null }>("SELECT last_error_kind FROM providers WHERE id = 'p2'")).toMatchObject({ last_error_kind: null });
    expect(await db.get<{ content: string }>("SELECT content FROM memories WHERE id = 'mem1'")).toMatchObject({ content: "memória antiga" });

    // Novas tabelas aceitam escrita e mantêm isolamento por usuário.
    await db.run(
      "INSERT INTO provider_metrics (id, user_id, provider, category, attempts, successes, failures, quality_sum, latency_sum_ms, tokens_sum, cost_sum_usd, consecutive_failures, created_at, updated_at) VALUES ('pm1', 'u1', 'local', 'math_science', 1, 1, 0, 1, 10, 0, 0, 0, ?, ?)",
      [now, now],
    );
    await db.run(
      "INSERT INTO routing_decisions (id, user_id, strategy, category, complexity, task_intent, requested, selected_provider, candidates, attempts, status, duration_ms, evaluation, created_at) VALUES ('rd1', 'u1', 'adaptive', 'math_science', 'low', 'deterministic_task', 'auto', 'local', '[]', '[]', 'completed', 10, '{}', ?)",
      [now],
    );
    expect(await db.get<{ count: number }>("SELECT count(*) AS count FROM provider_metrics WHERE user_id = 'u1'")).toMatchObject({ count: 1 });
    expect(await db.get<{ count: number }>("SELECT count(*) AS count FROM routing_decisions WHERE user_id = 'u1'")).toMatchObject({ count: 1 });

    // Exclusão do usuário continua removendo os novos dados por cascata.
    await db.run("DELETE FROM users WHERE id = 'u1'");
    expect(await db.get<{ count: number }>("SELECT count(*) AS count FROM provider_metrics")).toMatchObject({ count: 0 });
    expect(await db.get<{ count: number }>("SELECT count(*) AS count FROM routing_decisions")).toMatchObject({ count: 0 });

    await resetDatabaseForTests();
    expect(await getDatabase()).toBeDefined();
  });
});
