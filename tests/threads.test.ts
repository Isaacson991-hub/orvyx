import { beforeAll, describe, expect, it } from "vitest";
import { approveThreadStep, cancelThread, createThread, getThread, listThreads, recoverInterruptedThreads, resumeThread, runThread } from "@/threads/threads";
import { listProjects } from "@/projects/projects";
import { listMemories } from "@/memory/memory";
import { ensureMigrated } from "@/database";
import { makeUser, resetDb } from "./helpers";

describe("Fios de Intenção", () => {
  let user: { id: string };

  beforeAll(async () => {
    await resetDb();
    user = await makeUser("thread");
  });

  it("planeja, executa etapas reais e para em operação sensível até aprovação humana", async () => {
    const thread = await createThread(user.id, { objective: "criar um projeto de controle financeiro pessoal" });
    expect(thread.status).toBe("awaiting_approval");
    expect(thread.totalSteps).toBe(5);
    expect(thread.completedSteps).toBe(1);
    const steps = thread.steps!;
    expect(steps[0].status).toBe("completed");
    expect(steps[0].result?.summary.length).toBeGreaterThan(10);
    expect(steps[0].result?.agentExecutionId).toBeTruthy();
    expect(steps[1].toolId).toBe("project.create");
    expect(steps[1].requiresApproval).toBe(true);
    expect(steps[1].status).toBe("pending");
    expect(steps[1].result).toBeNull();
    expect(steps[1].approvedAt).toBeNull();
    // Dependências reais por ID de etapa.
    expect(steps[1].dependsOn).toEqual([steps[0].id]);
    expect(steps[3].dependsOn).toEqual([steps[1].id, steps[2].id]);
    // Nenhum projeto foi criado antes da aprovação.
    expect(await listProjects(user.id)).toHaveLength(0);

    // Aprovar uma etapa não sensível já concluída é recusado.
    await expect(approveThreadStep(user.id, thread.id, steps[0].id)).rejects.toMatchObject({ status: 409 });

    const approved = await approveThreadStep(user.id, thread.id);
    expect(approved.status).toBe("pending");
    expect(approved.steps![1].approvedAt).toBeTruthy();
    expect(approved.steps![1].status).toBe("pending"); // aprovar não executa sozinho

    const finished = await resumeThread(user.id, thread.id);
    expect(finished.status).toBe("completed");
    expect(finished.completedSteps).toBe(5);
    expect(finished.progress).toBe(100);
    expect(finished.completedAt).toBeTruthy();
    expect(finished.steps!.every((s) => s.status === "completed" && s.result?.summary && s.result.agentExecutionId)).toBe(true);
    expect(finished.steps![3].result?.summary).toContain("Revisão concluída");

    const projects = await listProjects(user.id);
    expect(projects).toHaveLength(1);
    expect(projects[0].name).toBe("Controle financeiro pessoal");
    expect((await listMemories(user.id, { layer: "long_term" })).some((m) => m.content.includes("Controle financeiro pessoal"))).toBe(true);

    // Fio concluído não aceita nova aprovação e retomar é idempotente.
    await expect(approveThreadStep(user.id, thread.id)).rejects.toMatchObject({ status: 409 });
    expect((await resumeThread(user.id, thread.id)).status).toBe("completed");
  });

  it("executa fio de CSV com três agentes e registra resultado operacional", async () => {
    const thread = await createThread(user.id, {
      objective: "analisar os dados de vendas mensais",
      csv: "mes,vendas\njan,100\nfev,150\nmar,120\nabr,180\n",
    });
    expect(thread.status).toBe("completed");
    expect(thread.totalSteps).toBe(3);
    expect(thread.steps!.map((s) => s.agentId)).toEqual(["analista", "critico", "curador"]);
    expect(thread.steps![0].result?.data).toMatchObject({ rowCount: 4 });
    expect(thread.steps![0].result?.toolsUsed).toContain("data.csv");
    expect(thread.steps![2].result?.toolsUsed).toContain("memory.save");
    const operational = await listMemories(user.id, { layer: "operational" });
    expect(operational.some((m) => m.source === "agent:curador" && m.content.includes("Fio concluído"))).toBe(true);
  });

  it("cancela fio em espera, cancela pendentes e impede retomada", async () => {
    const other = await makeUser("thread-cancel");
    const thread = await createThread(other.id, { objective: "criar um projeto de teste de cancelamento" });
    expect(thread.status).toBe("awaiting_approval");
    const cancelled = await cancelThread(other.id, thread.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.completedAt).toBeNull();
    const pendingAfter = cancelled.steps!.filter((s) => ["pending", "running"].includes(s.status));
    expect(pendingAfter).toHaveLength(0);
    expect(cancelled.steps!.some((s) => s.status === "cancelled")).toBe(true);
    expect(cancelled.steps![0].status).toBe("completed"); // resultado já comprovado é preservado
    await expect(resumeThread(other.id, thread.id)).rejects.toMatchObject({ status: 409 });
    await expect(approveThreadStep(other.id, thread.id)).rejects.toMatchObject({ status: 409 });
    expect(await listProjects(other.id)).toHaveLength(0);
    // Cancelar novamente é idempotente.
    expect((await cancelThread(other.id, thread.id)).status).toBe("cancelled");
  });

  it("recupera fio interrompido (running/planning estagnado) e volta etapas running para pending", async () => {
    const other = await makeUser("thread-recover");
    const thread = await createThread(other.id, { objective: "criar um projeto de teste de recuperação", autoRun: false });
    expect(thread.status).toBe("pending");
    const db = await ensureMigrated();
    const old = new Date(Date.now() - 120_000).toISOString();
    await db.run("UPDATE intention_threads SET status = 'running', updated_at = ? WHERE id = ? AND user_id = ?", [old, thread.id, other.id]);
    await db.run("UPDATE intention_steps SET status = 'running', started_at = ? WHERE id = ? AND user_id = ?", [old, thread.steps![0].id, other.id]);

    // Ainda recente: não é considerado estagnado.
    expect(await recoverInterruptedThreads(other.id, 600_000)).toBe(0);

    const recovered = await recoverInterruptedThreads(other.id, 30_000);
    expect(recovered).toBe(1);
    const after = await getThread(other.id, thread.id);
    expect(after.status).toBe("pending");
    expect(after.steps![0].status).toBe("pending");
    expect(after.steps![0].startedAt).toBeNull();

    // Pode ser executado novamente e para na aprovação, como esperado.
    const rerun = await runThread(other.id, thread.id);
    expect(rerun.status).toBe("awaiting_approval");
    expect(rerun.completedSteps).toBe(1);
    expect(await recoverInterruptedThreads(other.id, 0)).toBeGreaterThanOrEqual(0);
  });

  it("isola fios por usuário e lista por status", async () => {
    const other = await makeUser("thread-iso");
    const threads = await listThreads(user.id, { status: "completed" });
    expect(threads.length).toBeGreaterThanOrEqual(2);
    expect(threads.every((t) => t.status === "completed" && t.progress === 100)).toBe(true);
    const target = threads[0];
    await expect(getThread(other.id, target.id)).rejects.toMatchObject({ status: 404 });
    await expect(approveThreadStep(other.id, target.id)).rejects.toMatchObject({ status: 404 });
    await expect(cancelThread(other.id, target.id)).rejects.toMatchObject({ status: 404 });
    await expect(resumeThread(other.id, target.id)).rejects.toMatchObject({ status: 404 });
    expect(await listThreads(other.id)).toHaveLength(0);
  });
});
