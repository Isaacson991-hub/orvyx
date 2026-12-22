import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ensureMigrated, resetDatabaseForTests } from "@/database";
import {
  clearMemories,
  deleteMemory,
  listMemories,
  memoryStats,
  saveMemory,
  saveShortTermContext,
  searchMemory,
  updateMemory,
} from "@/memory/memory";
import { registerUser } from "@/lib/auth";
import { makeUser, resetDb } from "./helpers";

describe("memória em três camadas", () => {
  let userA: { id: string };
  let userB: { id: string };

  beforeAll(async () => {
    await resetDb();
    userA = await makeUser("mem-a");
    userB = await makeUser("mem-b");
  });

  it("salva nas três camadas, isola por usuário e calcula estatísticas", async () => {
    await saveMemory(userA.id, { layer: "long_term", content: "Prefiro relatórios objetivos com números antes do texto.", kind: "preference", importance: 4 });
    await saveMemory(userA.id, { layer: "short_term", content: "Contexto recente da conversa sobre relatórios.", kind: "conversation", importance: 2 });
    await saveMemory(userA.id, { layer: "operational", content: "Fio de análise concluído com 3 etapas.", kind: "thread_result", importance: 3 });
    await saveMemory(userB.id, { layer: "long_term", content: "Outro usuário também fala sobre relatórios.", importance: 5 });

    expect(await memoryStats(userA.id)).toEqual({ short_term: 1, long_term: 1, operational: 1, total: 3 });
    expect((await listMemories(userA.id, { layer: "long_term" })).map((m) => m.content)).toEqual(["Prefiro relatórios objetivos com números antes do texto."]);
    expect((await listMemories(userA.id)).every((m) => !m.content.includes("Outro usuário"))).toBe(true);
    expect((await listMemories(userA.id, { layer: "all" }))).toHaveLength(3);
  });

  it("deduplica conteúdo idêntico na mesma camada e eleva a importância", async () => {
    const first = await saveMemory(userA.id, { layer: "long_term", content: "Reunião semanal às segundas-feiras.", importance: 2 });
    expect(first.deduplicated).toBe(false);
    const again = await saveMemory(userA.id, { layer: "long_term", content: "  reunião semanal às segundas-feiras.  ", importance: 5 });
    expect(again.deduplicated).toBe(true);
    expect(again.memory.id).toBe(first.memory.id);
    expect(again.memory.importance).toBe(5);
    expect((await listMemories(userA.id, { layer: "long_term" })).filter((m) => m.content.includes("Reunião semanal"))).toHaveLength(1);
    // Mesmo conteúdo em outra camada não é deduplicado contra longo prazo.
    const otherLayer = await saveMemory(userA.id, { layer: "short_term", content: "Reunião semanal às segundas-feiras.", importance: 1 });
    expect(otherLayer.deduplicated).toBe(false);
  });

  it("busca lexical pontua relevância, importância e incrementa acessos", async () => {
    const results = await searchMemory(userA.id, "relatórios números", { layer: "all", limit: 5 });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].content).toContain("números antes do texto");
    expect(results[0].layer).toBe("long_term");
    expect(results[0].score).toBeGreaterThan(0);
    const stored = await (await ensureMigrated()).get<{ access_count: number }>("SELECT access_count FROM memories WHERE id = ?", [results[0].id]);
    expect(Number(stored?.access_count)).toBe(1);
    await searchMemory(userA.id, "relatórios", { layer: "long_term" });
    const storedAgain = await (await ensureMigrated()).get<{ access_count: number }>("SELECT access_count FROM memories WHERE id = ?", [results[0].id]);
    expect(Number(storedAgain?.access_count)).toBe(2);
    expect(await searchMemory(userA.id, "palavra-que-nao-existe-xyz")).toHaveLength(0);
    expect((await searchMemory(userB.id, "relatórios")).every((m) => m.content.includes("Outro usuário"))).toBe(true);
  });

  it("atualiza, exclui e limpa por camada sem afetar outro usuário", async () => {
    const saved = await saveMemory(userA.id, { layer: "long_term", content: "Fato temporário para edição.", importance: 1 });
    const updated = await updateMemory(userA.id, saved.memory.id, { content: "Fato editado para edição.", importance: 5, kind: "fact" });
    expect(updated.content).toBe("Fato editado para edição.");
    expect(updated.importance).toBe(5);
    expect(updated.kind).toBe("fact");
    await expect(updateMemory(userB.id, saved.memory.id, { content: "hack" })).rejects.toMatchObject({ status: 404 });
    await expect(deleteMemory(userB.id, saved.memory.id)).rejects.toMatchObject({ status: 404 });
    await deleteMemory(userA.id, saved.memory.id);
    await expect(deleteMemory(userA.id, saved.memory.id)).rejects.toMatchObject({ status: 404 });

    const beforeB = (await memoryStats(userB.id)).total;
    const removed = await clearMemories(userA.id, "short_term");
    expect(removed).toBeGreaterThanOrEqual(2);
    expect((await memoryStats(userA.id)).short_term).toBe(0);
    expect((await memoryStats(userB.id)).total).toBe(beforeB);
  });

  it("mantém um único contexto de curto prazo por conversa, com expiração", async () => {
    const conversationId = crypto.randomUUID();
    const first = await saveShortTermContext(userA.id, conversationId, "Usuário: oi\nORVYX: olá");
    const second = await saveShortTermContext(userA.id, conversationId, "Usuário: oi\nORVYX: olá\nUsuário: calcule 2+2");
    expect(second.id).toBe(first.id);
    expect(second.content).toContain("calcule 2+2");
    expect(second.expiresAt).toBeTruthy();
    const rows = (await listMemories(userA.id, { layer: "short_term" })).filter((m) => m.source === `conversation:${conversationId}`);
    expect(rows).toHaveLength(1);
  });

  it("persiste em arquivo SQLite após fechar e reabrir o banco", async () => {
    const dir = mkdtempSync(join(tmpdir(), "orvyx-mem-"));
    const file = join(dir, "persist.db");
    const original = process.env.ORVYX_DB_PATH;
    try {
      await resetDatabaseForTests();
      process.env.ORVYX_DB_PATH = file;
      await ensureMigrated();
      const { user } = await registerUser({ email: `persist-${crypto.randomUUID().slice(0, 6)}@example.com`, name: "Persist", password: "SenhaOrvyx123" });
      await saveMemory(user.id, { layer: "long_term", content: "Esta memória precisa sobreviver ao reinício.", importance: 5 });

      await resetDatabaseForTests(); // fecha o adaptador, como ao encerrar o processo
      await ensureMigrated(); // reabre o mesmo arquivo e roda migrações de forma idempotente
      const rows = await listMemories(user.id, { layer: "long_term" });
      expect(rows).toHaveLength(1);
      expect(rows[0].content).toBe("Esta memória precisa sobreviver ao reinício.");
      expect(await memoryStats(user.id)).toMatchObject({ long_term: 1, total: 1 });
    } finally {
      await resetDatabaseForTests();
      if (original === undefined) delete process.env.ORVYX_DB_PATH;
      else process.env.ORVYX_DB_PATH = original;
      rmSync(dir, { recursive: true, force: true });
      await ensureMigrated();
    }
  });
});
