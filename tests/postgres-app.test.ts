import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { ensureMigrated, resetDatabaseForTests, runMigrations, setDatabaseForTests } from "@/database";
import { createPostgresDb, type PgPoolLike, type PgResult } from "@/database/postgres";
import type { Row } from "@/database/transfer";
import { createConversation, getConversation, getConversationMessages, listConversations, sendMessage } from "@/core/chat";
import { getDashboard } from "@/core/dashboard";
import { deleteProject, createProject, addProjectFile, listProjectFiles } from "@/projects/projects";
import { deleteMemory, listMemories, saveMemory, searchMemory, updateMemory } from "@/memory/memory";
import { createThread, getThread, listThreads } from "@/threads/threads";
import { authenticateUser, issueSession, getUserBySessionToken, registerUser } from "@/lib/auth";
import { getUserSettings, updateUserSettings } from "@/lib/settings";
import { listProviderStatuses, updateProvider } from "@/providers/service";
import { ApiError } from "@/lib/validation";
import { TEST_PASSWORD } from "./helpers";

function makePool(pglite: PGlite): PgPoolLike {
  const query = async (sql: string, params: unknown[] = []): Promise<PgResult> => {
    const result = await pglite.query(sql, params as never[]);
    return { rows: result.rows as Row[], rowCount: result.affectedRows ?? 0 };
  };
  return { query, async connect() { return { query, release() {} }; } };
}

describe("ORVYX sobre PostgreSQL/Supabase (PGlite)", () => {
  let pglite: PGlite;
  let pool: PgPoolLike;

  beforeAll(async () => {
    pglite = new PGlite();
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
    pool = makePool(pglite);
    const db = createPostgresDb(pool);
    await runMigrations(db);
    setDatabaseForTests(db);
    await ensureMigrated();
  });

  afterAll(async () => {
    await resetDatabaseForTests();
    await pglite.close();
  });

  it("executa autenticação, chat, memória, projetos, fios, provedores e dashboard com SQL real no PostgreSQL", async () => {
    const email = `pg-user-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const { user: user1 } = await registerUser({ email, name: "Usuário PG", password: TEST_PASSWORD });
    expect((await authenticateUser(email, TEST_PASSWORD))?.id).toBe(user1.id);
    const session = await issueSession(user1.id, { ip: "127.0.0.1", userAgent: "vitest" });
    expect((await getUserBySessionToken(session.token))?.id).toBe(user1.id);

    const settings = await updateUserSettings(user1.id, { theme: "ivory", routingStrategy: "local_first", bio: "bio PG" });
    expect(settings).toMatchObject({ theme: "ivory", routingStrategy: "local_first", bio: "bio PG" });
    expect((await getUserSettings(user1.id)).routingStrategy).toBe("local_first");

    // Upsert de provedor com ON CONFLICT ... CASE WHEN (tradução de placeholders inclusa).
    const provider = await updateProvider(user1.id, "gemini", { apiKey: "AIza-fake-key-123456", enabled: true, model: "gemini-3.5-flash-lite" });
    expect(provider).toMatchObject({ id: "gemini", enabled: true, hasKey: true, model: "gemini-3.5-flash-lite" });
    const providerAgain = await updateProvider(user1.id, "gemini", { model: "gemini-3.5-flash-lite" });
    expect(providerAgain.hasKey).toBe(true);
    expect((await listProviderStatuses(user1.id)).providers.find((p) => p.id === "local")?.available).toBe(true);

    const conversation = await createConversation(user1.id, "Conversa PG");
    const sent = await sendMessage(user1.id, { conversationId: conversation.id, message: "calcule 2 ** 10" });
    expect(sent.result.provider).toBe("local");
    expect(sent.assistantMessage.content).toContain("1024");
    const messages = await getConversationMessages(user1.id, conversation.id);
    expect(messages.length).toBe(2);
    const conversations = await listConversations(user1.id);
    expect(conversations[0]?.messageCount).toBe(2);

    const saved = await saveMemory(user1.id, { content: "prefiro respostas curtas e objetivas", importance: 4 });
    expect(saved.memory.content).toContain("respostas curtas");
    expect((await searchMemory(user1.id, "respostas curtas")).length).toBe(1);
    const updated = await updateMemory(user1.id, saved.memory.id, { importance: 5 });
    expect(updated.importance).toBe(5);
    expect((await listMemories(user1.id)).length).toBeGreaterThanOrEqual(1);

    const project = await createProject(user1.id, { name: "Projeto PG", description: "teste" });
    const file = await addProjectFile(user1.id, project.id, { name: "nota.txt", content: "conteúdo" });
    expect((await listProjectFiles(user1.id, project.id)).map((f) => f.id)).toContain(file.id);

    const thread = await createThread(user1.id, { objective: "Planejar uma tarefa simples de teste", autoRun: false });
    expect((await getThread(user1.id, thread.id)).steps?.length).toBeGreaterThan(0);
    expect((await listThreads(user1.id)).some((t) => t.id === thread.id)).toBe(true);

    const dashboard = await getDashboard(user1.id);
    expect(dashboard.engine.database).toBe("Supabase PostgreSQL");
    expect(dashboard.engine.schemaVersion).toBe(6);
    expect(dashboard.stats.projects.total).toBe(1);
    expect(dashboard.stats.memories.total).toBeGreaterThanOrEqual(1);
    expect(dashboard.conversations.length).toBeGreaterThanOrEqual(1);

    // Isolamento entre usuários nas funções de domínio (além das políticas RLS).
    const { user: user2 } = await registerUser({
      email: `pg-other-${crypto.randomUUID().slice(0, 8)}@example.com`,
      name: "Outro Usuário",
      password: TEST_PASSWORD,
    });
    expect((await listConversations(user2.id)).length).toBe(0);
    await expect(listProjectFiles(user2.id, project.id)).rejects.toBeInstanceOf(ApiError);
    await expect(getConversation(user2.id, conversation.id)).rejects.toBeInstanceOf(ApiError);
    await expect(getThread(user2.id, thread.id)).rejects.toBeInstanceOf(ApiError);
    await expect(deleteProject(user2.id, project.id)).rejects.toBeInstanceOf(ApiError);
    await expect(deleteMemory(user2.id, saved.memory.id)).rejects.toBeInstanceOf(ApiError);
    expect((await listMemories(user2.id)).length).toBe(0);

    // Exclusão do usuário remove dados por cascata (FKs reais do PostgreSQL).
    await pglite.query("DELETE FROM users WHERE id = $1", [user1.id]);
    const countOf = async (table: string): Promise<number> => {
      const result = await pglite.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table} WHERE user_id = $1`, [user1.id]);
      return Number(result.rows[0]?.count ?? 0);
    };
    expect(await countOf("conversations")).toBe(0);
    expect(await countOf("projects")).toBe(0);
    expect(await countOf("providers")).toBe(0);
  });
});
