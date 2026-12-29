import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createSqliteDb } from "@/database/sqlite";
import { createPostgresDb, createSupabaseDb, mapPostgresError, translateSqlToPostgres, type PgPoolLike, type PgResult } from "@/database/postgres";
import { postgresMigrations } from "@/database/postgres-migrations";
import { createReadOnlyDb, getDatabase, resetDatabaseForTests, runMigrations } from "@/database";
import {
  DATA_TABLES,
  buildDataExport,
  exportDatabase,
  importData,
  validateExport,
  validateReferentialIntegrity,
  verifyTargetData,
  type Row,
} from "@/database/transfer";

function makePool(pglite: PGlite): PgPoolLike {
  const query = async (sql: string, params: unknown[] = []): Promise<PgResult> => {
    const result = await pglite.query(sql, params as never[]);
    return { rows: result.rows as Row[], rowCount: result.affectedRows ?? 0 };
  };
  return {
    query,
    async connect() {
      return { query, release() {} };
    },
  };
}

async function setupPostgres(): Promise<{ pglite: PGlite; pool: PgPoolLike; db: ReturnType<typeof createPostgresDb> }> {
  const pglite = new PGlite();
  await pglite.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
      )::uuid
    $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
    GRANT USAGE ON SCHEMA public TO authenticated;
  `);
  const pool = makePool(pglite);
  return { pglite, pool, db: createPostgresDb(pool) };
}

const NOW = "2026-12-28T00:00:00.000Z";

function seedRows(): Record<string, Row[]> {
  return {
    users: [
      { id: "11111111-1111-4111-8111-111111111111", email: "user1@example.com", name: "User 1", password_hash: "pbkdf2-sha256$100000$x$y", role: "user", recovery_code_hash: null, created_at: NOW, updated_at: NOW },
      { id: "22222222-2222-4222-8222-222222222222", email: "user2@example.com", name: "User 2", password_hash: "pbkdf2-sha256$100000$z$w", role: "user", recovery_code_hash: null, created_at: NOW, updated_at: NOW },
    ],
    user_settings: [
      { user_id: "11111111-1111-4111-8111-111111111111", theme: "obsidian", accent: "violet", reduced_motion: 0, default_provider: "auto", routing_strategy: "adaptive", memory_enabled: 1, bio: "", updated_at: NOW },
      { user_id: "22222222-2222-4222-8222-222222222222", theme: "ivory", accent: "ice", reduced_motion: 1, default_provider: "local", routing_strategy: "local_first", memory_enabled: 0, bio: "b", updated_at: NOW },
    ],
    conversations: [
      { id: "c1", user_id: "11111111-1111-4111-8111-111111111111", title: "Conversa 1", provider: "auto", created_at: NOW, updated_at: NOW },
      { id: "c2", user_id: "22222222-2222-4222-8222-222222222222", title: "Conversa 2", provider: "local", created_at: NOW, updated_at: NOW },
    ],
    messages: [
      { id: "m1", conversation_id: "c1", user_id: "11111111-1111-4111-8111-111111111111", role: "user", content: "oi", metadata: "{}", created_at: NOW },
      { id: "m2", conversation_id: "c2", user_id: "22222222-2222-4222-8222-222222222222", role: "assistant", content: "olá", metadata: "{}", created_at: NOW },
    ],
    memories: [
      { id: "mem1", user_id: "11111111-1111-4111-8111-111111111111", layer: "long_term", kind: "note", content: "memória 1", source: "manual", importance: 3, access_count: 0, expires_at: null, created_at: NOW, updated_at: NOW },
      { id: "mem2", user_id: "22222222-2222-4222-8222-222222222222", layer: "short_term", kind: "note", content: "memória 2", source: "manual", importance: 2, access_count: 1, expires_at: null, created_at: NOW, updated_at: NOW },
    ],
    providers: [
      { id: "p1", user_id: "11111111-1111-4111-8111-111111111111", provider: "gemini", enabled: 1, api_key_encrypted: "v1.a.b", model: "gemini-3.5-flash-lite", base_url: "https://example.invalid", last_tested_at: null, last_status: null, last_error: null, last_error_kind: null, created_at: NOW, updated_at: NOW },
      { id: "p2", user_id: "22222222-2222-4222-8222-222222222222", provider: "groq", enabled: 1, api_key_encrypted: "v1.c.d", model: "openai/gpt-oss-120b", base_url: "https://example.invalid", last_tested_at: null, last_status: null, last_error: null, last_error_kind: null, created_at: NOW, updated_at: NOW },
    ],
    projects: [{ id: "proj1", user_id: "11111111-1111-4111-8111-111111111111", name: "Projeto", description: "", status: "active", created_at: NOW, updated_at: NOW, archived_at: null }],
    project_files: [{ id: "pf1", project_id: "proj1", user_id: "11111111-1111-4111-8111-111111111111", name: "a.txt", kind: "text", content: "abc", size_bytes: 3, created_at: NOW, updated_at: NOW }],
    intention_threads: [{ id: "t1", user_id: "11111111-1111-4111-8111-111111111111", conversation_id: "c1", project_id: "proj1", title: "Fio", objective: "obj", description: "", status: "pending", created_at: NOW, updated_at: NOW, completed_at: null }],
    intention_steps: [{ id: "s1", thread_id: "t1", user_id: "11111111-1111-4111-8111-111111111111", position: 0, title: "Passo", description: "", agent_id: "core", tool_id: null, tool_input: "{}", depends_on: "[]", status: "pending", result: null, error: null, started_at: null, finished_at: null, approved_at: null, created_at: NOW }],
    agent_executions: [{ id: "ae1", user_id: "11111111-1111-4111-8111-111111111111", agent_id: "core", thread_id: "t1", step_id: "s1", task: "tarefa", status: "completed", input: "{}", output: "{}", error: null, duration_ms: 5, created_at: NOW }],
    tool_executions: [{ id: "te1", user_id: "11111111-1111-4111-8111-111111111111", thread_id: "t1", step_id: "s1", agent_id: "core", tool_id: "math.evaluate", input: "{}", output: "{}", status: "success", error: null, duration_ms: 2, created_at: NOW }],
    provider_metrics: [{ id: "pm1", user_id: "11111111-1111-4111-8111-111111111111", provider: "local", category: "*", attempts: 1, successes: 1, failures: 0, quality_sum: 1, latency_sum_ms: 10, tokens_sum: 0, cost_sum_usd: 0, consecutive_failures: 0, last_success_at: NOW, last_failure_at: null, last_error: null, created_at: NOW, updated_at: NOW }],
    routing_decisions: [{ id: "rd1", user_id: "11111111-1111-4111-8111-111111111111", conversation_id: "c1", message_id: "m1", strategy: "adaptive", category: "math_science", complexity: "low", task_intent: "deterministic_task", requested: "auto", selected_provider: "local", candidates: "[]", attempts: "[]", status: "completed", duration_ms: 5, estimated_cost_usd: 0, evaluation: "{}", created_at: NOW }],
    audit_logs: [{ id: "a1", user_id: "11111111-1111-4111-8111-111111111111", action: "auth.login", resource: "session", resource_id: null, ip: "127.0.0.1", metadata: "{}", created_at: NOW }],
    sessions: [{ id: "sess1", user_id: "11111111-1111-4111-8111-111111111111", token_hash: "hash1", expires_at: "2027-01-27T00:00:00.000Z", created_at: NOW, ip: null, user_agent: null }],
    rate_limits: [{ key: "login:127.0.0.1:a@b.c", count: 2, reset_at: NOW }],
  };
}

async function insertRows(db: ReturnType<typeof createPostgresDb>, tables: Record<string, Row[]>): Promise<void> {
  for (const table of DATA_TABLES) {
    for (const row of tables[table] ?? []) {
      const columns = Object.keys(row);
      const sqlitePlaceholders = columns.map(() => "?").join(", ");
      await db.run(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${sqlitePlaceholders})`,
        columns.map((column) => row[column]),
      );
    }
  }
}

describe("adaptador PostgreSQL/Supabase", () => {
  it("traduz placeholders e INSERT OR IGNORE sem alterar literais entre aspas", () => {
    expect(translateSqlToPostgres("SELECT ? AS a, '?' AS b, 'it''s ?' AS c, ? AS d")).toBe(
      "SELECT $1 AS a, '?' AS b, 'it''s ?' AS c, $2 AS d",
    );
    expect(translateSqlToPostgres("INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)")).toBe(
      "INSERT INTO user_settings (user_id, updated_at) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    );
    expect(translateSqlToPostgres("UPDATE t SET a = ? WHERE id = ?")).toBe("UPDATE t SET a = $1 WHERE id = $2");
  });

  it("mapeia erros de conexão sem expor a string de conexão", () => {
    const secret = "postgresql://postgres:super-secret-password@db.example.invalid:5432/postgres";
    const mapped = mapPostgresError({ code: "ECONNREFUSED", message: `connect ECONNREFUSED ${secret}` });
    expect(mapped.name).toBe("DatabaseError");
    expect(mapped.message).toBe("DATABASE_UNAVAILABLE");
    expect(JSON.stringify(mapped)).not.toContain("super-secret-password");
    expect(mapPostgresError({ code: "23505" }).message).toBe("DATABASE_CONFLICT");
    expect(mapPostgresError({ code: "23503" }).message).toBe("DATABASE_FOREIGN_KEY");
    expect(mapPostgresError({ code: "XX000", message: "internal details with " + secret }).message).toBe("DATABASE_ERROR");
  });

  it("consulta, executa alterações e faz rollback de lote em erro", async () => {
    const calls: string[] = [];
    let failOn: string | null = null;
    const client = {
      async query(sql: string): Promise<PgResult> {
        calls.push(sql);
        if (failOn && sql.includes(failOn)) throw Object.assign(new Error("boom"), { code: "23505" });
        if (sql.startsWith("SELECT")) return { rows: [{ count: 2 }], rowCount: 1 };
        return { rows: [], rowCount: 3 };
      },
      release() {},
    };
    const pool: PgPoolLike = {
      query: client.query,
      connect: async () => client,
    };
    const db = createPostgresDb(pool);
    expect(await db.all("SELECT ? AS count", [1])).toEqual([{ count: 2 }]);
    expect(await db.get("SELECT ? AS count", [1])).toEqual({ count: 2 });
    expect(await db.run("UPDATE t SET a = ?", [1])).toEqual({ changes: 3 });
    calls.length = 0;
    await db.execStatements(["CREATE TABLE a ()", "CREATE TABLE b ()"]);
    expect(calls).toEqual(["BEGIN", "CREATE TABLE a ()", "CREATE TABLE b ()", "COMMIT"]);

    calls.length = 0;
    failOn = "CREATE TABLE b";
    await expect(db.execStatements(["CREATE TABLE a ()", "CREATE TABLE b ()"])).rejects.toMatchObject({ message: "DATABASE_CONFLICT" });
    expect(calls).toEqual(["BEGIN", "CREATE TABLE a ()", "CREATE TABLE b ()", "ROLLBACK"]);
  });

  it("exige SUPABASE_DB_URL e não usa variável pública", async () => {
    const previous = process.env.SUPABASE_DB_URL;
    const previousDb = process.env.DATABASE_URL;
    delete process.env.SUPABASE_DB_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(createSupabaseDb()).rejects.toMatchObject({ message: "SUPABASE_DB_URL_MISSING" });
      await expect(createSupabaseDb({ connectionString: "mysql://invalido" })).rejects.toMatchObject({ message: "DATABASE_CONFIG_INVALID" });
    } finally {
      if (previous !== undefined) process.env.SUPABASE_DB_URL = previous;
      if (previousDb !== undefined) process.env.DATABASE_URL = previousDb;
    }
  });

  it("aplica migrações 1→6 no PostgreSQL preservando dados e ativando RLS", async () => {
    const { pglite, db } = await setupPostgres();
    try {
      const v1 = postgresMigrations.find((migration) => migration.version === 1);
      expect(v1).toBeDefined();
      await db.execStatements(v1!.statements);
      await db.execStatements([
        "CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)",
      ]);
      await db.run("INSERT INTO _migrations (version, name, applied_at) VALUES (1, 'initial_schema', ?)", [NOW]);
      const legacy = seedRows();
      await insertRows(db, {
        users: legacy.users,
        user_settings: legacy.user_settings.map((row) => {
          const copy = { ...row };
          delete copy.routing_strategy;
          return copy;
        }),
        providers: [
          { id: "p-old-gemini", user_id: "11111111-1111-4111-8111-111111111111", provider: "gemini", enabled: 1, api_key_encrypted: "v1.keep.me", model: "gemini-2.5-flash", base_url: "https://example.invalid", last_tested_at: null, last_status: null, last_error: null, created_at: NOW, updated_at: NOW },
          { id: "p-old-groq", user_id: "11111111-1111-4111-8111-111111111111", provider: "groq", enabled: 1, api_key_encrypted: "v1.keep.groq", model: "llama-3.3-70b-versatile", base_url: "https://example.invalid", last_tested_at: null, last_status: null, last_error: null, created_at: NOW, updated_at: NOW },
          { id: "p-custom", user_id: "22222222-2222-4222-8222-222222222222", provider: "openrouter", enabled: 1, api_key_encrypted: "v1.keep.or", model: "custom/modelo-valido", base_url: "https://example.invalid", last_tested_at: null, last_status: null, last_error: null, created_at: NOW, updated_at: NOW },
        ],
        conversations: seedRows().conversations,
        messages: seedRows().messages,
        memories: seedRows().memories,
      });

      await runMigrations(db);
      const versions = await db.all<{ version: number }>("SELECT version FROM _migrations ORDER BY version");
      expect(versions.map((row) => row.version)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(await db.get("SELECT name FROM users WHERE id = '11111111-1111-4111-8111-111111111111'")).toEqual({ name: "User 1" });
      expect(await db.get("SELECT title FROM conversations WHERE id = 'c1'")).toEqual({ title: "Conversa 1" });
      expect(await db.get("SELECT content FROM messages WHERE id = 'm1'")).toEqual({ content: "oi" });
      expect(await db.get("SELECT api_key_encrypted FROM providers WHERE id = 'p-old-gemini'")).toEqual({ api_key_encrypted: "v1.keep.me" });
      expect(await db.get("SELECT model FROM providers WHERE id = 'p-old-gemini'")).toEqual({ model: "gemini-3.5-flash-lite" });
      expect(await db.get("SELECT model FROM providers WHERE id = 'p-old-groq'")).toEqual({ model: "openai/gpt-oss-120b" });
      expect(await db.get("SELECT model FROM providers WHERE id = 'p-custom'")).toEqual({ model: "custom/modelo-valido" });
      expect(await db.get("SELECT routing_strategy FROM user_settings WHERE user_id = '11111111-1111-4111-8111-111111111111'")).toEqual({ routing_strategy: "adaptive" });
      expect(await db.get("SELECT last_error_kind FROM providers WHERE id = 'p-old-groq'")).toEqual({ last_error_kind: null });

      const tables = await db.all<{ tablename: string; rowsecurity: boolean }>(
        "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_migrations' ORDER BY tablename",
      );
      expect(tables.length).toBe(17);
      expect(tables.every((row) => row.rowsecurity)).toBe(true);
      const policies = await db.all<{ tablename: string }>("SELECT tablename FROM pg_policies WHERE schemaname = 'public'");
      expect(policies.length).toBe(16);
      expect(policies.map((row) => row.tablename)).not.toContain("rate_limits");
      const rlsMigration = postgresMigrations.find((migration) => migration.version === 5)!;
      expect(rlsMigration.statements.join("\n")).toContain("rate_limits ENABLE ROW LEVEL SECURITY");
      expect(rlsMigration.statements.join("\n")).toContain("auth.uid()");
    } finally {
      await pglite.close();
    }
  });

  it("modo somente leitura bloqueia escritas e mantém leituras e schema já migrado", async () => {
    const sqlite = createSqliteDb(":memory:");
    const previous = process.env.ORVYX_DB_READ_ONLY;
    try {
      await runMigrations(sqlite);
      process.env.ORVYX_DB_READ_ONLY = "1";
      const readOnly = createReadOnlyDb(sqlite);
      const rows = await readOnly.all<{ x: number }>("SELECT 1 AS x");
      expect(rows).toEqual([{ x: 1 }]);
      await expect(readOnly.run("INSERT INTO rate_limits (key, count, reset_at) VALUES (?, ?, ?)", ["k", 1, NOW])).rejects.toMatchObject({
        message: "DATABASE_READ_ONLY",
      });
      await expect(readOnly.execStatements(["CREATE TABLE extra (id TEXT)"])).rejects.toMatchObject({
        message: "DATABASE_READ_ONLY",
      });
      await expect(runMigrations(readOnly)).resolves.toBeUndefined();
      const empty = createReadOnlyDb(createSqliteDb(":memory:"));
      await expect(runMigrations(empty)).rejects.toMatchObject({ message: "DATABASE_READ_ONLY" });
    } finally {
      if (previous === undefined) delete process.env.ORVYX_DB_READ_ONLY;
      else process.env.ORVYX_DB_READ_ONLY = previous;
    }
  });

  it("isola dados por usuário via RLS no PostgreSQL", async () => {
    const { pglite, db } = await setupPostgres();
    try {
      await runMigrations(db);
      await insertRows(db, seedRows());
      await pglite.exec("SET ROLE authenticated");
      await pglite.query("SELECT set_config('request.jwt.claim.sub', $1, false)", ["11111111-1111-4111-8111-111111111111"]);

      const conversations = await pglite.query<{ id: string; user_id: string }>("SELECT id, user_id FROM conversations ORDER BY id");
      expect(conversations.rows).toEqual([{ id: "c1", user_id: "11111111-1111-4111-8111-111111111111" }]);
      const memories = await pglite.query<{ id: string }>("SELECT id FROM memories ORDER BY id");
      expect(memories.rows.map((row) => row.id)).toEqual(["mem1"]);
      const providers = await pglite.query<{ id: string; user_id: string }>("SELECT id, user_id FROM providers ORDER BY id");
      expect(providers.rows).toEqual([{ id: "p1", user_id: "11111111-1111-4111-8111-111111111111" }]);
      const users = await pglite.query<{ id: string }>("SELECT id FROM users ORDER BY id");
      expect(users.rows).toEqual([{ id: "11111111-1111-4111-8111-111111111111" }]);

      // Não consegue ler, alterar nem apagar registro de outro usuário.
      await pglite.query("UPDATE conversations SET title = 'hack' WHERE id = $1", ["c2"]);
      await pglite.query("DELETE FROM memories WHERE id = $1", ["mem2"]);
      await pglite.query("INSERT INTO conversations (id, user_id, title, provider, created_at, updated_at) VALUES ($1, $2, $3, 'auto', $4, $5)", ["c3", "11111111-1111-4111-8111-111111111111", "Nova", NOW, NOW]);
      let rlsError: unknown = null;
      try {
        await pglite.query("INSERT INTO conversations (id, user_id, title, provider, created_at, updated_at) VALUES ($1, $2, $3, 'auto', $4, $5)", ["c4", "22222222-2222-4222-8222-222222222222", "Proibida", NOW, NOW]);
      } catch (error) {
        rlsError = error;
      }
      expect(rlsError).not.toBeNull();
      expect(String((rlsError as { code?: string }).code ?? (rlsError as Error).message)).toMatch(/42501|row-level security/i);
      await pglite.exec("RESET ROLE");

      const all = await pglite.query<{ id: string; title: string; user_id: string }>("SELECT id, title, user_id FROM conversations ORDER BY id");
      expect(all.rows).toEqual([
        { id: "c1", title: "Conversa 1", user_id: "11111111-1111-4111-8111-111111111111" },
        { id: "c2", title: "Conversa 2", user_id: "22222222-2222-4222-8222-222222222222" },
        { id: "c3", title: "Nova", user_id: "11111111-1111-4111-8111-111111111111" },
      ]);
      const mem2 = await pglite.query<{ id: string }>("SELECT id FROM memories WHERE id = 'mem2'");
      expect(mem2.rows).toHaveLength(1);
    } finally {
      await pglite.close();
    }
  });

  it("exporta SQLite, importa no PostgreSQL, valida contagens/checksums/FKs e faz rollback em falha", async () => {
    const sqlite = createSqliteDb(":memory:");
    const { pglite, pool } = await setupPostgres();
    try {
      await runMigrations(sqlite);
      const sourceRows = seedRows();
      for (const table of DATA_TABLES) {
        for (const row of sourceRows[table] ?? []) {
          const columns = Object.keys(row);
          await sqlite.run(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
            columns.map((column) => row[column]),
          );
        }
      }
      const exported = await exportDatabase(sqlite);
      expect(exported.sourceEngine).toBe("sqlite");
      expect(Object.keys(exported.tables).sort()).toEqual([...DATA_TABLES, "_migrations"].sort());
      expect(exported.counts.users).toBe(2);
      expect(exported.counts.messages).toBe(2);
      expect((await validateExport(exported)).ok).toBe(true);
      expect(validateReferentialIntegrity(exported.tables)).toEqual([]);

      const targetDb = createPostgresDb(pool);
      await runMigrations(targetDb);
      const report = await importData(pool, exported);
      expect(report.verified).toBe(true);
      expect(report.imported.users).toBe(2);
      expect(report.counts.messages).toBe(2);
      expect(report.counts.providers).toBe(2);
      const verification = await verifyTargetData(pool, exported);
      expect(verification.ok).toBe(true);
      expect(verification.counts.users).toBe(2);

      // Importar de novo em destino não vazio falha e preserva os dados existentes.
      await expect(importData(pool, exported)).rejects.toThrow(/TARGET_NOT_EMPTY:users/);
      const after = await pool.query("SELECT count(*)::int AS count FROM users");
      expect(after.rows[0].count).toBe(2);

      // Exportação com chave estrangeira inválida é rejeitada antes de qualquer escrita.
      const brokenTables = structuredClone(exported.tables);
      brokenTables.messages.push({ id: "m-orphan", conversation_id: "nao-existe", user_id: "11111111-1111-4111-8111-111111111111", role: "user", content: "x", metadata: "{}", created_at: NOW });
      const broken = await buildDataExport(brokenTables, "sqlite");
      expect((await validateExport(broken)).ok).toBe(true);
      expect(validateReferentialIntegrity(broken.tables).some((issue) => issue.includes("messages.conversation_id"))).toBe(true);
      await expect(importData(pool, broken)).rejects.toThrow(/SOURCE_INTEGRITY_FAILED/);
      const still = await pool.query("SELECT count(*)::int AS count FROM messages");
      expect(still.rows[0].count).toBe(2);

      // Violação de integridade entre usuários é rejeitada antes de qualquer escrita.
      const partial = structuredClone(exported);
      partial.tables.messages = partial.tables.messages.map((row) => ({ ...row }));
      partial.tables.messages[0].user_id = "22222222-2222-4222-8222-222222222222"; // FK válida, porém pertence a outro usuário que a conversa c1
      const partialChecksum = await buildDataExport(partial.tables, "sqlite");
      await expect(importData(pool, partialChecksum)).rejects.toThrow(/SOURCE_INTEGRITY_FAILED/);
      const unchanged = await verifyTargetData(pool, exported);
      expect(unchanged.ok).toBe(true);
    } finally {
      await sqlite.close?.();
      await pglite.close();
    }
  });

  it("faz rollback total quando um erro ocorre no meio da importação", async () => {
    const sqlite = createSqliteDb(":memory:");
    const { pglite, pool } = await setupPostgres();
    try {
      await runMigrations(sqlite);
      await runMigrations(createPostgresDb(pool));
      const rows = seedRows();
      for (const table of DATA_TABLES) {
        for (const row of rows[table] ?? []) {
          const columns = Object.keys(row);
          await sqlite.run(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
            columns.map((column) => row[column]),
          );
        }
      }
      const exported = await exportDatabase(sqlite);
      // Duplica uma chave primária em messages para forçar erro no meio da transação,
      // depois que users/conversations já foram inseridos.
      const duplicatedTables = structuredClone(exported.tables);
      duplicatedTables.messages.push({ ...duplicatedTables.messages[0], content: "duplicada" });
      const duplicated = await buildDataExport(duplicatedTables, "sqlite");
      expect((await validateExport(duplicated)).ok).toBe(true);
      await expect(importData(pool, duplicated)).rejects.toBeTruthy();
      const after = await pool.query("SELECT count(*)::int AS count FROM users");
      expect(after.rows[0].count).toBe(0);
      const afterMessages = await pool.query("SELECT count(*)::int AS count FROM messages");
      expect(afterMessages.rows[0].count).toBe(0);
      // O destino continua utilizável e aceita a exportação íntegra.
      const report = await importData(pool, exported);
      expect(report.verified).toBe(true);
    } finally {
      await sqlite.close?.();
      await pglite.close();
    }
  });

  it("não cai silenciosamente para SQLite/D1: produção sem Supabase falha fechado", async () => {
    const env = process.env as Record<string, string | undefined>;
    const saved = {
      url: process.env.SUPABASE_DB_URL,
      dbUrl: process.env.DATABASE_URL,
      mode: process.env.ORVYX_DB,
      nodeEnv: process.env.NODE_ENV,
      testMode: process.env.ORVYX_TEST_MODE,
    };
    delete process.env.SUPABASE_DB_URL;
    delete process.env.DATABASE_URL;
    try {
      process.env.ORVYX_DB = "supabase";
      await expect(getDatabase()).rejects.toMatchObject({ message: "SUPABASE_DB_URL_MISSING" });
      await resetDatabaseForTests();

      process.env.ORVYX_DB = "d1";
      await expect(getDatabase()).rejects.toMatchObject({ message: "D1_UNAVAILABLE" });
      await resetDatabaseForTests();

      // Auto em produção sem Supabase não pode cair para SQLite nem para D1.
      process.env.ORVYX_DB = "auto";
      env.NODE_ENV = "production";
      delete process.env.ORVYX_TEST_MODE;
      await expect(getDatabase()).rejects.toMatchObject({ message: "SUPABASE_DB_URL_MISSING" });
      await resetDatabaseForTests();

      // SQLite explícito também é bloqueado em produção.
      process.env.ORVYX_DB = "sqlite";
      await expect(getDatabase()).rejects.toMatchObject({ message: "SQLITE_DISABLED_IN_PRODUCTION" });
      await resetDatabaseForTests();

      process.env.ORVYX_DB = "desconhecido";
      await expect(getDatabase()).rejects.toMatchObject({ message: "DATABASE_MODE_INVALID" });
      await resetDatabaseForTests();

      // Produção com Supabase configurado seleciona Supabase (o pool é preguiçoso).
      process.env.ORVYX_DB = "auto";
      process.env.SUPABASE_DB_URL = "postgresql://orvyx:fake@127.0.0.1:5432/postgres";
      const selected = await getDatabase();
      expect(selected.kind).toBe("supabase");
      await resetDatabaseForTests();
    } finally {
      if (saved.url === undefined) delete process.env.SUPABASE_DB_URL;
      else process.env.SUPABASE_DB_URL = saved.url;
      if (saved.dbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = saved.dbUrl;
      if (saved.mode === undefined) delete process.env.ORVYX_DB;
      else process.env.ORVYX_DB = saved.mode;
      env.NODE_ENV = saved.nodeEnv;
      if (saved.testMode === undefined) delete process.env.ORVYX_TEST_MODE;
      else process.env.ORVYX_TEST_MODE = saved.testMode;
      await resetDatabaseForTests();
    }
  });

  it("inclui todas as 17 tabelas de dados e 6 migrações PostgreSQL", () => {
    expect(DATA_TABLES.length).toBe(17);
    expect(postgresMigrations.map((migration) => migration.version)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

const liveIt = process.env.SUPABASE_DB_URL ? it : it.skip;
liveIt("conecta ao Supabase real quando SUPABASE_DB_URL está configurado", async () => {
  const db = await createSupabaseDb();
  try {
    const row = await db.get<{ ok: number }>("SELECT 1 AS ok");
    expect(row).toEqual({ ok: 1 });
    // Verifica também que o adaptador traduz corretamente uma consulta real.
    const count = await db.get<{ count: number }>("SELECT count(*)::int AS count FROM _migrations");
    expect(typeof count?.count).toBe("number");
  } finally {
    await db.close?.();
  }
});
