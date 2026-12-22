import { AGENTS } from "@/agents/definitions";
import { listConversations, type Conversation } from "@/core/chat";
import { getSchemaStatus } from "@/database";
import { nowIso, addDaysIso } from "@/database/types";
import { getUserSettings, type UserSettings } from "@/lib/settings";
import { listMemories, memoryStats } from "@/memory/memory";
import { listProviderStatuses, type ProviderStatus } from "@/providers/service";
import { listProjects, type Project } from "@/projects/projects";
import { listThreads, recoverInterruptedThreads, type IntentionThread } from "@/threads/threads";
import { ensureMigrated } from "@/database";

export interface AgentDashboardInfo {
  id: string;
  name: string;
  role: string;
  description: string;
  accent: string;
  responsibilities: string[];
  tools: string[];
  limitations: string[];
  stats: { total: number; completed: number; failed: number; lastAt: string | null; lastStatus: string | null; lastTask: string | null; lastSummary: string | null };
}

export interface ActivityItem {
  id: string;
  action: string;
  title: string;
  detail: string;
  createdAt: string;
  resourceId: string | null;
}

const ACTIVITY_LABELS: Record<string, string> = {
  "auth.register": "Conta criada",
  "auth.login": "Novo acesso",
  "auth.logout": "Sessão encerrada",
  "auth.password_change": "Senha alterada",
  "auth.password_reset": "Senha redefinida",
  "auth.recovery_regenerated": "Código de recuperação regenerado",
  "settings.update": "Configurações atualizadas",
  "project.create": "Projeto criado",
  "project.update": "Projeto atualizado",
  "project.archive": "Projeto arquivado",
  "project.unarchive": "Projeto reativado",
  "project.delete": "Projeto excluído",
  "project.file.add": "Arquivo adicionado ao projeto",
  "project.file.delete": "Arquivo removido do projeto",
  "thread.create": "Fio de intenção criado",
  "thread.completed": "Fio de intenção concluído",
  "thread.failed": "Fio de intenção falhou",
  "thread.awaiting_approval": "Fio aguardando aprovação",
  "thread.approve": "Etapa aprovada",
  "thread.cancel": "Fio cancelado",
  "thread.recover": "Fio recuperado após interrupção",
  "conversation.delete": "Conversa excluída",
  "memory.clear": "Memórias removidas",
  "provider.update": "Provedor atualizado",
  "provider.test": "Provedor testado",
  "tool.run": "Ferramenta executada",
  "account.delete": "Conta excluída",
};

export async function getDashboard(userId: string) {
  const db = await ensureMigrated();
  const dayAgo = addDaysIso(-1);
  await recoverInterruptedThreads(userId, 15_000);

  const [settings, projects, threads, conversations, memStats, providerInfo, schema, recentMemories] = await Promise.all([
    getUserSettings(userId),
    listProjects(userId, "all"),
    listThreads(userId, { limit: 100 }),
    listConversations(userId, 5),
    memoryStats(userId),
    listProviderStatuses(userId),
    getSchemaStatus(),
    listMemories(userId, { limit: 4 }),
  ]);

  const projectStats = await db.get<{ total: number; active: number; archived: number }>(
    "SELECT count(*) AS total, sum(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active, sum(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archived FROM projects WHERE user_id = ?",
    [userId],
  );
  const conversationStats = await db.get<{ conversations: number; messages: number }>(
    "SELECT (SELECT count(*) FROM conversations WHERE user_id = ?) AS conversations, (SELECT count(*) FROM messages WHERE user_id = ?) AS messages",
    [userId, userId],
  );
  const executionStats = await db.get<{ total: number; last24h: number }>(
    "SELECT count(*) AS total, sum(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last24h FROM agent_executions WHERE user_id = ?",
    [dayAgo, userId],
  );
  const toolStats = await db.get<{ total: number; success: number; error: number }>(
    "SELECT count(*) AS total, sum(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS success, sum(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error FROM tool_executions WHERE user_id = ?",
    [userId],
  );

  const grouped = await db.all<{ agent_id: string; status: string; count: number }>(
    "SELECT agent_id, status, count(*) AS count FROM agent_executions WHERE user_id = ? GROUP BY agent_id, status",
    [userId],
  );
  const recentExecRows = await db.all<{ agent_id: string; task: string; status: string; output: string; created_at: string }>(
    "SELECT agent_id, task, status, output, created_at FROM agent_executions WHERE user_id = ? ORDER BY created_at DESC LIMIT 120",
    [userId],
  );
  const latestByAgent = new Map<string, { task: string; status: string; summary: string; createdAt: string }>();
  for (const row of recentExecRows) {
    if (latestByAgent.has(row.agent_id)) continue;
    let summary = "";
    try {
      summary = String((JSON.parse(row.output || "{}") as { summary?: string }).summary ?? "");
    } catch {
      summary = "";
    }
    latestByAgent.set(row.agent_id, { task: row.task, status: row.status, summary, createdAt: row.created_at });
  }
  const agents: AgentDashboardInfo[] = AGENTS.map((agent) => {
    const rows = grouped.filter((row) => row.agent_id === agent.id);
    const completed = rows.filter((r) => r.status === "completed").reduce((acc, r) => acc + Number(r.count), 0);
    const failed = rows.filter((r) => r.status === "failed").reduce((acc, r) => acc + Number(r.count), 0);
    const latest = latestByAgent.get(agent.id);
    return {
      ...agent,
      stats: {
        total: completed + failed,
        completed,
        failed,
        lastAt: latest?.createdAt ?? null,
        lastStatus: latest?.status ?? null,
        lastTask: latest?.task ?? null,
        lastSummary: latest?.summary ?? null,
      },
    };
  });

  const auditRows = await db.all<{ id: string; action: string; resource_id: string | null; metadata: string; created_at: string }>(
    "SELECT id, action, resource_id, metadata, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 12",
    [userId],
  );
  const activity: ActivityItem[] = auditRows.map((row) => {
    let detail = "";
    try {
      const meta = JSON.parse(row.metadata || "{}") as Record<string, unknown>;
      detail = String(meta.name ?? meta.title ?? meta.steps ? `${meta.steps ?? ""} etapa(s)` : meta.name ?? meta.title ?? meta.steps ?? "");
    } catch {
      detail = "";
    }
    return {
      id: row.id,
      action: row.action,
      title: ACTIVITY_LABELS[row.action] ?? row.action,
      detail,
      createdAt: row.created_at,
      resourceId: row.resource_id,
    };
  });

  const activeStatuses = ["pending", "planning", "running", "awaiting_approval"];
  const threadStats = {
    total: threads.length,
    active: threads.filter((t) => activeStatuses.includes(t.status)).length,
    awaitingApproval: threads.filter((t) => t.status === "awaiting_approval").length,
    completed: threads.filter((t) => t.status === "completed").length,
    failed: threads.filter((t) => t.status === "failed").length,
  };

  return {
    user: null as null | { name: string; email: string },
    settings: settings as UserSettings,
    stats: {
      projects: { total: Number(projectStats?.total ?? 0), active: Number(projectStats?.active ?? projects.filter((p) => p.status === "active").length), archived: Number(projectStats?.archived ?? projects.filter((p) => p.status === "archived").length) },
      threads: threadStats,
      conversations: { total: Number(conversationStats?.conversations ?? 0), messages: Number(conversationStats?.messages ?? 0) },
      memories: memStats,
      executions: { total: Number(executionStats?.total ?? 0), last24h: Number(executionStats?.last24h ?? 0) },
      tools: { total: Number(toolStats?.total ?? 0), success: Number(toolStats?.success ?? 0), error: Number(toolStats?.error ?? 0) },
      agentsActiveLast24h: new Set(recentExecRows.filter((r) => r.created_at >= dayAgo).map((r) => r.agent_id)).size,
    },
    engine: {
      local: true,
      model: "orvyx-local-v1",
      defaultProvider: providerInfo.defaultProvider,
      externalActive: providerInfo.providers.filter((p) => p.id !== "local" && p.available).map((p) => p.id),
      database: schema.engine,
      schemaVersion: schema.current,
      schemaLatest: schema.latest,
      checkedAt: nowIso(),
    },
    projects: projects.slice(0, 5) as Project[],
    threads: threads.slice(0, 6) as IntentionThread[],
    conversations: conversations as Conversation[],
    recentMemories,
    agents,
    activity,
    providers: providerInfo.providers as ProviderStatus[],
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
