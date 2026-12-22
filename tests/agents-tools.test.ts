import { beforeAll, describe, expect, it } from "vitest";
import { AGENTS, AGENT_IDS, getAgentDefinition } from "@/agents/definitions";
import { runAgent } from "@/agents/runtime";
import { ApprovalRequiredError, executeTool, getTool, listTools } from "@/tools";
import { createProject, listProjects } from "@/projects/projects";
import { makeUser, resetDb } from "./helpers";

describe("agentes e ferramentas", () => {
  let user: { id: string };

  beforeAll(async () => {
    await resetDb();
    user = await makeUser("agent");
  });

  it("define exatamente nove agentes com identidade e ferramentas permitidas", () => {
    expect(AGENT_IDS).toHaveLength(9);
    expect(AGENTS).toHaveLength(9);
    expect(new Set(AGENT_IDS).size).toBe(9);
    for (const agent of AGENTS) {
      expect(agent.name.length).toBeGreaterThan(2);
      expect(agent.description.length).toBeGreaterThan(10);
      // O NÚCLEO coordena e delega; os demais especialistas têm ferramentas reais atribuídas.
      if (agent.id === "nucleo") expect(agent.tools).toHaveLength(0);
      else expect(agent.tools.length).toBeGreaterThan(0);
      expect(getAgentDefinition(agent.id)?.name).toBe(agent.name);
    }
    expect(getAgentDefinition("inexistente")).toBeNull();
  });

  it("registra 17 ferramentas com schema, risco e agentes autorizados", () => {
    const tools = listTools();
    expect(tools).toHaveLength(17);
    expect(new Set(tools.map((t) => t.id)).size).toBe(17);
    for (const tool of tools) {
      expect(Array.isArray(tool.inputSchema)).toBe(true);
      // Toda ferramenta tem schema, exceto integration.provider_status, que não recebe campos.
      if (tool.id === "integration.provider_status") expect(tool.inputSchema).toHaveLength(0);
      else expect(tool.inputSchema.length).toBeGreaterThan(0);
      expect(tool.allowedAgents?.length ?? 0).toBeGreaterThan(0);
      for (const agentId of tool.allowedAgents ?? []) {
        expect(getAgentDefinition(agentId)?.tools).toContain(tool.id);
      }
    }
    expect(tools.filter((t) => t.requiresApprovalInThread).map((t) => t.id).sort()).toEqual(["memory.delete", "project.archive", "project.create"]);
    expect(getTool("project.create")?.risk).toBe("moderate");
    expect(getTool("memory.delete")?.risk).toBe("high");
  });

  it("executa os nove agentes de verdade e registra cada execução no banco", async () => {
    const results = [];
    for (const id of AGENT_IDS) {
      const result = await runAgent({ userId: user.id, agentId: id, task: `Tarefa real de teste para ${id}: criar um projeto de organização financeira`, source: "api" });
      results.push(result);
      expect(result.status).toBe("completed");
      expect(result.summary.trim().length).toBeGreaterThan(10);
      expect(result.executionId).toBeTruthy();
      expect(result.agentId).toBe(id);
    }
    expect(results.find((r) => r.agentId === "estrategista")?.toolsUsed).toContain("planning.decompose");
    expect(results.find((r) => r.agentId === "construtor")?.toolsUsed).toContain("project.structure");
    expect(results.find((r) => r.agentId === "pesquisador")?.limitations.join(" ")).toContain("memória");
    expect(results.find((r) => r.agentId === "executor")?.summary).toContain("Nenhuma ferramenta");
    const db = (await import("@/database")).ensureMigrated();
    const rows = await (await db).all<{ count: number }>("SELECT count(*) AS count FROM agent_executions WHERE user_id = ?", [user.id]);
    expect(Number(rows[0]?.count)).toBeGreaterThanOrEqual(9);
  });

  it("rejeita agente desconhecido e ferramenta não autorizada", async () => {
    await expect(runAgent({ userId: user.id, agentId: "hacker", task: "x" })).rejects.toMatchObject({ status: 400 });
    const denied = await runAgent({ userId: user.id, agentId: "critico", task: "x", toolInvocation: { toolId: "math.evaluate", input: { expression: "1+1" } } });
    expect(denied.status).toBe("failed");
    expect(denied.error).toContain("não está autorizado");
    await expect(executeTool("math.evaluate", { expression: "1+1" }, { userId: user.id, agentId: "critico" })).rejects.toMatchObject({ status: 403 });
  });

  it("exige aprovação humana para operações sensíveis dentro de um fio", async () => {
    const before = (await listProjects(user.id)).length;
    await expect(
      executeTool("project.create", { name: "Projeto Bloqueado", description: "não deve ser criado sem aprovação" }, { userId: user.id, agentId: "construtor", threadId: "thread-x" }),
    ).rejects.toBeInstanceOf(ApprovalRequiredError);
    expect((await listProjects(user.id)).length).toBe(before);

    // Fora de fio, a mesma ferramenta funciona (ação direta do chat/API).
    const direct = await executeTool("project.create", { name: "Projeto Direto", description: "criado por ação direta" }, { userId: user.id, agentId: "construtor" });
    expect(direct.summary).toContain("Projeto Direto");
    expect((await listProjects(user.id)).length).toBe(before + 1);
  });

  it("valida entrada de ferramenta e calcula matemática real via registro", async () => {
    const out = await executeTool("math.evaluate", { expression: "round(sqrt(144) * 2.5)" }, { userId: user.id, agentId: "analista" });
    expect(out.data).toMatchObject({ value: 30, formatted: "30" });
    await expect(executeTool("math.evaluate", { expression: "1+1; process.exit()" }, { userId: user.id, agentId: "analista" })).rejects.toBeTruthy();
    await expect(executeTool("math.evaluate", { expressao: "1+1" }, { userId: user.id, agentId: "analista" })).rejects.toMatchObject({ status: 400 });
    await expect(executeTool("nao.existe", {}, { userId: user.id })).rejects.toMatchObject({ status: 400 });
  });

  it("cria projeto com nome validado e isola projetos entre usuários", async () => {
    const other = await makeUser("agent-other");
    const project = await createProject(other.id, { name: "Projeto do Outro", description: "privado" });
    expect(await listProjects(user.id)).not.toContainEqual(expect.objectContaining({ id: project.id }));
    await expect(createProject(user.id, { name: "x" })).rejects.toMatchObject({ status: 400 });
    await expect(createProject(user.id, { name: "Inválido", description: "x".repeat(2100) })).rejects.toMatchObject({ status: 400 });
  });
});
