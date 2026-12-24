import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { getUserById } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";
import { safeJsonParse } from "@/lib/validation";

function parseMaybe(value: string): unknown {
  return safeJsonParse<unknown>(value, value);
}

/** Complete export of one user's data, without any credential material. */
export async function exportUserData(userId: string) {
  const db = await ensureMigrated();
  const user = await getUserById(userId);
  const settings = await getUserSettings(userId);
  const conversations = await db.all("SELECT id, title, provider, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY created_at", [userId]);
  const messages = await db.all<{ metadata: string }>("SELECT id, conversation_id, role, content, metadata, created_at FROM messages WHERE user_id = ? ORDER BY created_at", [userId]);
  const projects = await db.all("SELECT id, name, description, status, created_at, updated_at, archived_at FROM projects WHERE user_id = ? ORDER BY created_at", [userId]);
  const projectFiles = await db.all("SELECT id, project_id, name, kind, content, size_bytes, created_at, updated_at FROM project_files WHERE user_id = ? ORDER BY created_at", [userId]);
  const memories = await db.all("SELECT id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE user_id = ? ORDER BY created_at", [userId]);
  const threads = await db.all("SELECT id, conversation_id, project_id, title, objective, description, status, created_at, updated_at, completed_at FROM intention_threads WHERE user_id = ? ORDER BY created_at", [userId]);
  const steps = await db.all<{ tool_input: string; depends_on: string; result: string | null }>(
    "SELECT id, thread_id, position, title, description, agent_id, tool_id, tool_input, depends_on, status, result, error, started_at, finished_at, approved_at, created_at FROM intention_steps WHERE user_id = ? ORDER BY thread_id, position",
    [userId],
  );
  const agentExecutions = await db.all<{ input: string; output: string }>(
    "SELECT id, agent_id, thread_id, step_id, task, status, input, output, error, duration_ms, created_at FROM agent_executions WHERE user_id = ? ORDER BY created_at",
    [userId],
  );
  const toolExecutions = await db.all<{ input: string; output: string }>(
    "SELECT id, thread_id, step_id, agent_id, tool_id, input, output, status, error, duration_ms, created_at FROM tool_executions WHERE user_id = ? ORDER BY created_at",
    [userId],
  );
  const providers = await db.all("SELECT provider, enabled, model, base_url, last_tested_at, last_status, last_error, created_at, updated_at FROM providers WHERE user_id = ? ORDER BY provider", [userId]);
  const providerMetrics = await db.all("SELECT provider, category, attempts, successes, failures, quality_sum, latency_sum_ms, tokens_sum, cost_sum_usd, consecutive_failures, last_success_at, last_failure_at, last_error, updated_at FROM provider_metrics WHERE user_id = ? ORDER BY provider, category", [userId]);
  const routingDecisions = await db.all<{ candidates: string; attempts: string; evaluation: string }>("SELECT id, conversation_id, strategy, category, complexity, task_intent, requested, selected_provider, candidates, attempts, status, duration_ms, estimated_cost_usd, evaluation, created_at FROM routing_decisions WHERE user_id = ? ORDER BY created_at", [userId]);
  const auditLogs = await db.all<{ metadata: string }>("SELECT id, action, resource, resource_id, metadata, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at", [userId]);

  return {
    app: "ORVYX",
    exportedAt: nowIso(),
    formatVersion: 1,
    user: { ...user, settings },
    conversations,
    messages: messages.map((m) => ({ ...m, metadata: parseMaybe(m.metadata) })),
    projects,
    projectFiles,
    memories,
    intentionThreads: threads,
    intentionSteps: steps.map((s) => ({ ...s, tool_input: parseMaybe(s.tool_input), depends_on: parseMaybe(s.depends_on), result: s.result ? parseMaybe(s.result) : null })),
    agentExecutions: agentExecutions.map((e) => ({ ...e, input: parseMaybe(e.input), output: parseMaybe(e.output) })),
    toolExecutions: toolExecutions.map((e) => ({ ...e, input: parseMaybe(e.input), output: parseMaybe(e.output) })),
    providers,
    providerMetrics,
    routingDecisions: routingDecisions.map((d) => ({ ...d, candidates: parseMaybe(d.candidates), attempts: parseMaybe(d.attempts), evaluation: parseMaybe(d.evaluation) })),
    auditLogs: auditLogs.map((a) => ({ ...a, metadata: parseMaybe(a.metadata) })),
  };
}
