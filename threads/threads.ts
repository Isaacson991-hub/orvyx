import { getAgentDefinition } from "@/agents/definitions";
import { runAgent, type AgentContextItem } from "@/agents/runtime";
import { buildPlan, type PlanInput } from "@/core/planner";
import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { logAudit } from "@/lib/audit";
import { getProject } from "@/projects/projects";
import { getTool } from "@/tools";
import { ApprovalRequiredError } from "@/tools/types";
import { badRequest, conflict, notFound, oneOf, optionalString, requireString, safeJsonParse } from "@/lib/validation";

export const THREAD_STATUSES = ["pending", "planning", "running", "awaiting_approval", "completed", "failed", "cancelled"] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];
export type StepStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export const THREAD_STATUS_LABELS: Record<ThreadStatus, string> = {
  pending: "Pendente",
  planning: "Planejando",
  running: "Em execução",
  awaiting_approval: "Aguardando aprovação",
  completed: "Concluído",
  failed: "Falhou",
  cancelled: "Cancelado",
};

export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  pending: "Pendente",
  running: "Em execução",
  completed: "Concluída",
  failed: "Falhou",
  cancelled: "Cancelada",
};

export interface StepResult {
  summary: string;
  data?: unknown;
  limitations?: string[];
  agentExecutionId?: string;
  agentId?: string;
  toolsUsed?: string[];
  completedAt?: string;
  toolExecutionId?: string;
}

export interface ThreadStep {
  id: string;
  threadId: string;
  position: number;
  title: string;
  description: string;
  agentId: string;
  agentName: string;
  toolId: string | null;
  toolInput: Record<string, unknown>;
  dependsOn: string[];
  status: StepStatus;
  result: StepResult | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  approvedAt: string | null;
  requiresApproval: boolean;
  createdAt: string;
}

export interface IntentionThread {
  id: string;
  userId: string;
  conversationId: string | null;
  projectId: string | null;
  title: string;
  objective: string;
  description: string;
  status: ThreadStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  totalSteps: number;
  completedSteps: number;
  progress: number;
  steps?: ThreadStep[];
}

interface ThreadRow {
  id: string;
  user_id: string;
  conversation_id: string | null;
  project_id: string | null;
  title: string;
  objective: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  total_steps?: number;
  completed_steps?: number;
}

interface StepRow {
  id: string;
  thread_id: string;
  user_id: string;
  position: number;
  title: string;
  description: string;
  agent_id: string;
  tool_id: string | null;
  tool_input: string;
  depends_on: string;
  status: string;
  result: string | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  approved_at: string | null;
  created_at: string;
}

const THREAD_SELECT = `SELECT t.id, t.user_id, t.conversation_id, t.project_id, t.title, t.objective, t.description, t.status, t.created_at, t.updated_at, t.completed_at,
  (SELECT count(*) FROM intention_steps s WHERE s.thread_id = t.id) AS total_steps,
  (SELECT count(*) FROM intention_steps s WHERE s.thread_id = t.id AND s.status = 'completed') AS completed_steps
  FROM intention_threads t`;

function mapStep(row: StepRow): ThreadStep {
  const def = getAgentDefinition(row.agent_id);
  const tool = row.tool_id ? getTool(row.tool_id) : undefined;
  const parsedResult = safeJsonParse<StepResult | null>(row.result, null);
  return {
    id: row.id,
    threadId: row.thread_id,
    position: Number(row.position),
    title: row.title,
    description: row.description,
    agentId: row.agent_id,
    agentName: def?.name ?? row.agent_id.toUpperCase(),
    toolId: row.tool_id,
    toolInput: safeJsonParse<Record<string, unknown>>(row.tool_input, {}),
    dependsOn: safeJsonParse<string[]>(row.depends_on, []),
    status: (["pending", "running", "completed", "failed", "cancelled"].includes(row.status) ? row.status : "pending") as StepStatus,
    result: parsedResult,
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    approvedAt: row.approved_at,
    requiresApproval: Boolean(tool?.requiresApprovalInThread),
    createdAt: row.created_at,
  };
}

function mapThread(row: ThreadRow): IntentionThread {
  const total = Number(row.total_steps ?? 0);
  const completed = Number(row.completed_steps ?? 0);
  return {
    id: row.id,
    userId: row.user_id,
    conversationId: row.conversation_id,
    projectId: row.project_id,
    title: row.title,
    objective: row.objective,
    description: row.description,
    status: (THREAD_STATUSES.includes(row.status as ThreadStatus) ? row.status : "pending") as ThreadStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    totalSteps: total,
    completedSteps: completed,
    progress: total ? Math.round((completed / total) * 100) : 0,
  };
}

async function selectThreadRow(userId: string, threadId: string): Promise<ThreadRow> {
  const db = await ensureMigrated();
  const row = await db.get<ThreadRow>(`${THREAD_SELECT} WHERE t.id = ? AND t.user_id = ?`, [threadId, userId]);
  if (!row) throw notFound("Fio de intenção não encontrado.");
  return row;
}

async function selectSteps(userId: string, threadId: string): Promise<StepRow[]> {
  const db = await ensureMigrated();
  return db.all<StepRow>(
    "SELECT id, thread_id, user_id, position, title, description, agent_id, tool_id, tool_input, depends_on, status, result, error, started_at, finished_at, approved_at, created_at FROM intention_steps WHERE thread_id = ? AND user_id = ? ORDER BY position ASC",
    [threadId, userId],
  );
}

export async function listThreads(userId: string, options: { status?: ThreadStatus | "all"; limit?: number } = {}): Promise<IntentionThread[]> {
  const db = await ensureMigrated();
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 200);
  const params: unknown[] = [userId];
  let where = "t.user_id = ?";
  if (options.status && options.status !== "all") {
    where += " AND t.status = ?";
    params.push(options.status);
  }
  params.push(limit);
  const rows = await db.all<ThreadRow>(`${THREAD_SELECT} WHERE ${where} ORDER BY t.updated_at DESC LIMIT ?`, params);
  return rows.map(mapThread);
}

export async function getThread(userId: string, threadId: string): Promise<IntentionThread> {
  const row = await selectThreadRow(userId, threadId);
  const steps = await selectSteps(userId, threadId);
  return { ...mapThread(row), steps: steps.map(mapStep) };
}

export interface CreateThreadInput extends PlanInput {
  title?: string;
  conversationId?: string | null;
  projectId?: string | null;
  autoRun?: boolean;
  source?: string;
  ip?: string | null;
}

export async function createThread(userId: string, input: CreateThreadInput): Promise<IntentionThread> {
  const db = await ensureMigrated();
  const objective = requireString(input.objective, "objective", { min: 3, max: 2500 });
  if (input.projectId) await getProject(userId, input.projectId);
  if (input.conversationId) {
    const conversation = await db.get<{ id: string }>("SELECT id FROM conversations WHERE id = ? AND user_id = ?", [input.conversationId, userId]);
    if (!conversation) throw notFound("Conversa não encontrada.");
  }
  const plan = buildPlan({ objective, csv: input.csv, code: input.code, text: input.text });
  const title = optionalString(input.title, "title", { max: 100, fallback: plan.title }) || plan.title;
  const threadId = crypto.randomUUID();
  const now = nowIso();
  // Status "planning" exists as a real, observable state while steps are built.
  await db.run(
    "INSERT INTO intention_threads (id, user_id, conversation_id, project_id, title, objective, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'planning', ?, ?)",
    [threadId, userId, input.conversationId ?? null, input.projectId ?? null, title, objective, plan.description, now, now],
  );
  const stepIds = plan.steps.map(() => crypto.randomUUID());
  for (let index = 0; index < plan.steps.length; index++) {
    const step = plan.steps[index];
    const dependsOn = step.dependsOn.map((depIndex) => stepIds[depIndex]).filter(Boolean);
    await db.run(
      `INSERT INTO intention_steps (id, thread_id, user_id, position, title, description, agent_id, tool_id, tool_input, depends_on, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        stepIds[index],
        threadId,
        userId,
        index,
        step.title,
        step.description,
        step.agentId,
        step.toolId,
        JSON.stringify(step.toolInput ?? {}),
        JSON.stringify(dependsOn),
        now,
      ],
    );
  }
  await db.run("UPDATE intention_threads SET status = 'pending', updated_at = ? WHERE id = ? AND user_id = ?", [nowIso(), threadId, userId]);
  await logAudit(userId, "thread.create", "thread", threadId, input.ip ?? null, { kind: plan.kind, steps: plan.steps.length, source: input.source ?? "ui" });
  if (input.autoRun === false) return getThread(userId, threadId);
  return runThread(userId, threadId);
}

/**
 * Recovers threads left "running"/"planning" after an interruption. Only stale
 * rows are touched, so a concurrent execution in another instance is safe.
 */
export async function recoverInterruptedThreads(userId: string, staleMs = 15_000): Promise<number> {
  const db = await ensureMigrated();
  const cutoff = new Date(Date.now() - staleMs).toISOString();
  const stale = await db.all<{ id: string }>(
    "SELECT id FROM intention_threads WHERE user_id = ? AND status IN ('running', 'planning') AND updated_at < ?",
    [userId, cutoff],
  );
  const now = nowIso();
  for (const thread of stale) {
    // Claim the recovery atomically: only one worker updates the stale row.
    const claimed = await db.run(
      "UPDATE intention_threads SET status = 'pending', updated_at = ? WHERE id = ? AND user_id = ? AND status IN ('running', 'planning') AND updated_at < ?",
      [now, thread.id, userId, cutoff],
    );
    if (!claimed.changes) continue;
    await db.run(
      "UPDATE intention_steps SET status = 'pending', started_at = NULL, finished_at = NULL WHERE thread_id = ? AND user_id = ? AND status = 'running'",
      [thread.id, userId],
    );
    await logAudit(userId, "thread.recover", "thread", thread.id, null, { reason: "stale_execution" });
  }
  return stale.length;
}

async function finishThread(userId: string, threadId: string, status: "completed" | "failed" | "cancelled" | "awaiting_approval"): Promise<void> {
  const db = await ensureMigrated();
  const now = nowIso();
  await db.run("UPDATE intention_threads SET status = ?, updated_at = ?, completed_at = ? WHERE id = ? AND user_id = ?", [
    status,
    now,
    status === "completed" ? now : null,
    threadId,
    userId,
  ]);
}

/**
 * Executes ready steps in order. Stops at a sensitive step without approval,
 * marks a step complete only after a verified agent/tool result, and never
 * loops more times than there are steps.
 */
export async function runThread(userId: string, threadId: string, options: { recoverStaleMs?: number; ip?: string | null } = {}): Promise<IntentionThread> {
  const db = await ensureMigrated();
  const staleMs = options.recoverStaleMs ?? 0;
  let thread = await selectThreadRow(userId, threadId);
  if (thread.status === "completed" || thread.status === "cancelled") return getThread(userId, threadId);

  if (thread.status === "running" || thread.status === "planning") {
    const staleCutoff = new Date(Date.now() - staleMs).toISOString();
    if (thread.updated_at > staleCutoff) return getThread(userId, threadId);
    const recovered = await recoverInterruptedThreads(userId, staleMs);
    if (!recovered) {
      // Another worker holds the claim; return current state without duplicating work.
      thread = await selectThreadRow(userId, threadId);
      if (thread.status === "running" || thread.status === "planning") return getThread(userId, threadId);
    }
  } else if (thread.status === "failed") {
    // Explicit resume: retry failed steps only.
    await db.run("UPDATE intention_steps SET status = 'pending', error = NULL, started_at = NULL, finished_at = NULL WHERE thread_id = ? AND user_id = ? AND status = 'failed'", [
      threadId,
      userId,
    ]);
  }

  // Atomically move the thread to running from a resumable state.
  const claimedThread = await db.run(
    "UPDATE intention_threads SET status = 'running', updated_at = ?, completed_at = NULL WHERE id = ? AND user_id = ? AND status IN ('pending', 'awaiting_approval', 'failed', 'running', 'planning')",
    [nowIso(), threadId, userId],
  );
  if (!claimedThread.changes) return getThread(userId, threadId);

  let safety = 0;
  const maxIterations = 64;
  for (;;) {
    if (++safety > maxIterations) {
      await finishThread(userId, threadId, "failed");
      throw new Error("Limite de iterações do fio excedido. O fluxo foi interrompido para evitar ciclo.");
    }
    const current = await selectThreadRow(userId, threadId);
    if (current.status === "cancelled") return getThread(userId, threadId);
    const stepRows = await selectSteps(userId, threadId);
    if (!stepRows.length) {
      await finishThread(userId, threadId, "failed");
      return getThread(userId, threadId);
    }
    const pending = stepRows.filter((step) => step.status === "pending");
    if (!pending.length) {
      const failed = stepRows.find((step) => step.status === "failed");
      if (failed) await finishThread(userId, threadId, "failed");
      else await finishThread(userId, threadId, "completed");
      await logAudit(userId, failed ? "thread.failed" : "thread.completed", "thread", threadId, options.ip ?? null, { steps: stepRows.length });
      break;
    }
    const byId = new Map(stepRows.map((step) => [step.id, step]));
    const ready = pending.find((step) => {
      const deps = safeJsonParse<string[]>(step.depends_on, []);
      return deps.every((depId) => byId.get(depId)?.status === "completed");
    });
    if (!ready) {
      // No pending step is ready. Dependencies failed, are missing, or form a cycle.
      const first = pending[0];
      const deps = safeJsonParse<string[]>(first.depends_on, []);
      const problem = deps.some((depId) => ["failed", "cancelled"].includes(byId.get(depId)?.status ?? ""))
        ? "Uma dependência falhou ou foi cancelada."
        : "Dependência não satisfeita ou ciclo detectado no grafo de etapas.";
      const now = nowIso();
      await db.run("UPDATE intention_steps SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'", [problem, now, first.id, userId]);
      await finishThread(userId, threadId, "failed");
      await logAudit(userId, "thread.failed", "thread", threadId, options.ip ?? null, { reason: problem, stepId: first.id });
      break;
    }

    const tool = ready.tool_id ? getTool(ready.tool_id) : undefined;
    if (ready.tool_id && !tool) {
      const now = nowIso();
      await db.run("UPDATE intention_steps SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'", [
        `Ferramenta não registrada: ${ready.tool_id}`,
        now,
        ready.id,
        userId,
      ]);
      await finishThread(userId, threadId, "failed");
      break;
    }
    if (tool?.requiresApprovalInThread && !ready.approved_at) {
      await finishThread(userId, threadId, "awaiting_approval");
      await logAudit(userId, "thread.awaiting_approval", "thread", threadId, options.ip ?? null, { stepId: ready.id, toolId: ready.tool_id });
      break;
    }

    const startedAt = nowIso();
    const claim = await db.run(
      "UPDATE intention_steps SET status = 'running', started_at = ?, finished_at = NULL, error = NULL WHERE id = ? AND thread_id = ? AND user_id = ? AND status = 'pending'",
      [startedAt, ready.id, threadId, userId],
    );
    if (!claim.changes) continue; // another worker claimed this step
    await db.run("UPDATE intention_threads SET updated_at = ? WHERE id = ? AND user_id = ?", [startedAt, threadId, userId]);

    const previous: AgentContextItem[] = [];
    for (const depId of safeJsonParse<string[]>(ready.depends_on, [])) {
      const dep = byId.get(depId);
      if (!dep) continue;
      const depResult = safeJsonParse<StepResult | null>(dep.result, null);
      previous.push({ title: dep.title, agentId: dep.agent_id, summary: depResult?.summary ?? "", data: depResult?.data });
    }

    try {
      const agentResult = await runAgent({
        userId,
        agentId: ready.agent_id,
        task: ready.description || ready.title,
        objective: current.objective,
        previous,
        toolInvocation: ready.tool_id
          ? { toolId: ready.tool_id, input: safeJsonParse<Record<string, unknown>>(ready.tool_input, {}) }
          : undefined,
        threadId,
        stepId: ready.id,
        approved: Boolean(ready.approved_at),
        source: "thread",
        ip: options.ip ?? undefined,
      });
      const finishedAt = nowIso();
      if (agentResult.status === "completed" && agentResult.summary.trim()) {
        const result: StepResult = {
          summary: agentResult.summary,
          data: agentResult.data,
          limitations: agentResult.limitations,
          agentExecutionId: agentResult.executionId,
          agentId: agentResult.agentId,
          toolsUsed: agentResult.toolsUsed,
          completedAt: finishedAt,
        };
        const updated = await db.run(
          "UPDATE intention_steps SET status = 'completed', result = ?, error = NULL, finished_at = ? WHERE id = ? AND thread_id = ? AND user_id = ? AND status = 'running'",
          [JSON.stringify(result), finishedAt, ready.id, threadId, userId],
        );
        if (!updated.changes) return getThread(userId, threadId); // cancelled concurrently
      } else {
        const message = agentResult.error || "A etapa não produziu resultado verificável.";
        await db.run(
          "UPDATE intention_steps SET status = 'failed', result = ?, error = ?, finished_at = ? WHERE id = ? AND thread_id = ? AND user_id = ? AND status = 'running'",
          [JSON.stringify({ summary: agentResult.summary, limitations: agentResult.limitations }), message, finishedAt, ready.id, threadId, userId],
        );
        await finishThread(userId, threadId, "failed");
        await logAudit(userId, "thread.failed", "thread", threadId, options.ip ?? null, { stepId: ready.id, error: message });
        break;
      }
    } catch (error) {
      const finishedAt = nowIso();
      if (error instanceof ApprovalRequiredError) {
        await db.run("UPDATE intention_steps SET status = 'pending', started_at = NULL, finished_at = NULL WHERE id = ? AND user_id = ? AND status = 'running'", [
          ready.id,
          userId,
        ]);
        await finishThread(userId, threadId, "awaiting_approval");
        break;
      }
      const message = error instanceof Error ? error.message : "Falha inesperada na etapa.";
      await db.run("UPDATE intention_steps SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND thread_id = ? AND user_id = ? AND status = 'running'", [
        message,
        finishedAt,
        ready.id,
        threadId,
        userId,
      ]);
      await finishThread(userId, threadId, "failed");
      await logAudit(userId, "thread.failed", "thread", threadId, options.ip ?? null, { stepId: ready.id, error: message });
      break;
    }
    await db.run("UPDATE intention_threads SET updated_at = ? WHERE id = ? AND user_id = ?", [nowIso(), threadId, userId]);
  }
  return getThread(userId, threadId);
}

export async function approveThreadStep(userId: string, threadId: string, stepId?: string, ip?: string | null): Promise<IntentionThread> {
  const db = await ensureMigrated();
  const thread = await selectThreadRow(userId, threadId);
  if (["completed", "cancelled"].includes(thread.status)) throw conflict("Este fio já foi encerrado e não aceita aprovação.");
  const steps = await selectSteps(userId, threadId);
  let target: StepRow | undefined;
  if (stepId) {
    target = steps.find((step) => step.id === stepId);
    if (!target) throw notFound("Etapa não encontrada neste fio.");
  } else {
    target = steps.find((step) => step.status === "pending" && !step.approved_at && step.tool_id && getTool(step.tool_id)?.requiresApprovalInThread);
  }
  if (!target) throw badRequest("Nenhuma etapa pendente de aprovação.");
  if (target.status !== "pending") throw conflict("Somente etapas pendentes podem ser aprovadas.");
  const tool = target.tool_id ? getTool(target.tool_id) : undefined;
  if (!tool?.requiresApprovalInThread) throw badRequest("Esta etapa não exige aprovação.");
  const now = nowIso();
  await db.run("UPDATE intention_steps SET approved_at = ? WHERE id = ? AND thread_id = ? AND user_id = ? AND status = 'pending'", [now, target.id, threadId, userId]);
  if (thread.status === "awaiting_approval" || thread.status === "failed") {
    await db.run("UPDATE intention_threads SET status = 'pending', updated_at = ? WHERE id = ? AND user_id = ?", [now, threadId, userId]);
  }
  await logAudit(userId, "thread.approve", "thread", threadId, ip ?? null, { stepId: target.id, toolId: target.tool_id });
  return getThread(userId, threadId);
}

export async function resumeThread(userId: string, threadId: string, ip?: string | null): Promise<IntentionThread> {
  const thread = await selectThreadRow(userId, threadId);
  if (thread.status === "completed") return getThread(userId, threadId);
  if (thread.status === "cancelled") throw conflict("Um fio cancelado não pode ser retomado. Crie um novo fio.");
  const now = nowIso();
  const db = await ensureMigrated();
  if (thread.status === "failed") {
    await db.run(
      "UPDATE intention_steps SET status = 'pending', error = NULL, started_at = NULL, finished_at = NULL WHERE thread_id = ? AND user_id = ? AND status = 'failed'",
      [threadId, userId],
    );
    await db.run("UPDATE intention_threads SET status = 'pending', updated_at = ? WHERE id = ? AND user_id = ?", [now, threadId, userId]);
  }
  if (thread.status === "running" || thread.status === "planning") {
    await db.run("UPDATE intention_threads SET updated_at = ? WHERE id = ? AND user_id = ?", [new Date(Date.now() - 60_000).toISOString(), threadId, userId]);
  }
  return runThread(userId, threadId, { recoverStaleMs: 0, ip: ip ?? null });
}

export async function cancelThread(userId: string, threadId: string, ip?: string | null): Promise<IntentionThread> {
  const db = await ensureMigrated();
  const thread = await selectThreadRow(userId, threadId);
  if (["completed", "cancelled"].includes(thread.status)) return getThread(userId, threadId);
  const now = nowIso();
  await db.run("UPDATE intention_threads SET status = 'cancelled', updated_at = ?, completed_at = NULL WHERE id = ? AND user_id = ?", [now, threadId, userId]);
  await db.run("UPDATE intention_steps SET status = 'cancelled', finished_at = ? WHERE thread_id = ? AND user_id = ? AND status IN ('pending', 'running')", [now, threadId, userId]);
  await logAudit(userId, "thread.cancel", "thread", threadId, ip ?? null, {});
  return getThread(userId, threadId);
}

export async function assertThreadStatus(value: unknown): Promise<ThreadStatus> {
  return oneOf(value, THREAD_STATUSES, "status");
}
