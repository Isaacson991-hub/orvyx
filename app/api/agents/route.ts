import { AGENTS, getAgentDefinition } from "@/agents/definitions";
import { ensureMigrated } from "@/database";
import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface ExecutionRow {
  id: string;
  agent_id: string;
  thread_id: string | null;
  task: string;
  status: string;
  output: string;
  error: string | null;
  duration_ms: number;
  created_at: string;
}

export async function GET() {
  try {
    const user = await requireUser();
    const db = await ensureMigrated();
    const grouped = await db.all<{ agent_id: string; status: string; count: number }>(
      "SELECT agent_id, status, count(*) AS count FROM agent_executions WHERE user_id = ? GROUP BY agent_id, status",
      [user.id],
    );
    const rows = await db.all<ExecutionRow>(
      "SELECT id, agent_id, thread_id, task, status, output, error, duration_ms, created_at FROM agent_executions WHERE user_id = ? ORDER BY created_at DESC LIMIT 360",
      [user.id],
    );
    const agents = AGENTS.map((agent) => {
      const stats = grouped.filter((row) => row.agent_id === agent.id);
      const completed = stats.filter((s) => s.status === "completed").reduce((acc, s) => acc + Number(s.count), 0);
      const failed = stats.filter((s) => s.status === "failed").reduce((acc, s) => acc + Number(s.count), 0);
      const recent = rows
        .filter((row) => row.agent_id === agent.id)
        .slice(0, 5)
        .map((row) => {
          let summary = "";
          try {
            summary = String((JSON.parse(row.output || "{}") as { summary?: string }).summary ?? "");
          } catch {
            summary = "";
          }
          return {
            id: row.id,
            threadId: row.thread_id,
            task: row.task.slice(0, 240),
            status: row.status,
            summary: (summary || row.error || "").slice(0, 400),
            error: row.error,
            durationMs: Number(row.duration_ms),
            createdAt: row.created_at,
          };
        });
      const toolDefs = agent.tools;
      return { ...agent, tools: toolDefs, stats: { total: completed + failed, completed, failed }, recent };
    });
    return ok({ agents });
  } catch (error) {
    return errorResponse(error);
  }
}

export { getAgentDefinition };
