import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { logAudit } from "@/lib/audit";
import { badRequest, notFound, oneOf, optionalString, requireString } from "@/lib/validation";

export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string;
  status: "active" | "archived";
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  fileCount?: number;
  threadCount?: number;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  userId: string;
  name: string;
  kind: ProjectFileKind;
  content: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export const PROJECT_FILE_KINDS = ["csv", "json", "markdown", "code", "text"] as const;
export type ProjectFileKind = (typeof PROJECT_FILE_KINDS)[number];

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  file_count?: number;
  thread_count?: number;
}

interface FileRow {
  id: string;
  project_id: string;
  user_id: string;
  name: string;
  kind: string;
  content: string;
  size_bytes: number;
  created_at: string;
  updated_at: string;
}

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    status: row.status === "archived" ? "archived" : "active",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    fileCount: row.file_count !== undefined ? Number(row.file_count) : undefined,
    threadCount: row.thread_count !== undefined ? Number(row.thread_count) : undefined,
  };
}

function mapFile(row: FileRow): ProjectFile {
  return {
    id: row.id,
    projectId: row.project_id,
    userId: row.user_id,
    name: row.name,
    kind: row.kind as ProjectFileKind,
    content: row.content,
    sizeBytes: Number(row.size_bytes),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listProjects(userId: string, status: "active" | "archived" | "all" = "all"): Promise<Project[]> {
  const db = await ensureMigrated();
  const params: unknown[] = [userId];
  let where = "p.user_id = ?";
  if (status !== "all") {
    where += " AND p.status = ?";
    params.push(status);
  }
  const rows = await db.all<ProjectRow>(
    `SELECT p.id, p.user_id, p.name, p.description, p.status, p.created_at, p.updated_at, p.archived_at,
       (SELECT count(*) FROM project_files f WHERE f.project_id = p.id AND f.user_id = p.user_id) AS file_count,
       (SELECT count(*) FROM intention_threads t WHERE t.project_id = p.id AND t.user_id = p.user_id) AS thread_count
     FROM projects p WHERE ${where} ORDER BY (p.status = 'archived'), p.updated_at DESC LIMIT 200`,
    params,
  );
  return rows.map(mapProject);
}

export async function getProject(userId: string, projectId: string): Promise<Project> {
  const db = await ensureMigrated();
  const row = await db.get<ProjectRow>(
    `SELECT p.id, p.user_id, p.name, p.description, p.status, p.created_at, p.updated_at, p.archived_at,
       (SELECT count(*) FROM project_files f WHERE f.project_id = p.id AND f.user_id = p.user_id) AS file_count,
       (SELECT count(*) FROM intention_threads t WHERE t.project_id = p.id AND t.user_id = p.user_id) AS thread_count
     FROM projects p WHERE p.id = ? AND p.user_id = ?`,
    [projectId, userId],
  );
  if (!row) throw notFound("Projeto não encontrado.");
  return mapProject(row);
}

export async function createProject(
  userId: string,
  input: { name: unknown; description?: unknown },
  meta: { source?: string; ip?: string | null; skipAudit?: boolean } = {},
): Promise<Project> {
  const db = await ensureMigrated();
  const name = requireString(input.name, "name", { min: 2, max: 80 });
  const description = optionalString(input.description, "description", { max: 2000 });
  const count = await db.get<{ count: number }>("SELECT count(*) AS count FROM projects WHERE user_id = ? AND status = 'active'", [userId]);
  if (Number(count?.count ?? 0) >= 100) throw badRequest("Limite de 100 projetos ativos atingido. Arquive algum projeto.");
  const id = crypto.randomUUID();
  const now = nowIso();
  await db.run("INSERT INTO projects (id, user_id, name, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)", [
    id,
    userId,
    name,
    description,
    now,
    now,
  ]);
  if (!meta.skipAudit) await logAudit(userId, "project.create", "project", id, meta.ip ?? null, { name, source: meta.source ?? "ui" });
  return getProject(userId, id);
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: { name?: unknown; description?: unknown },
  ip?: string | null,
): Promise<Project> {
  const db = await ensureMigrated();
  const current = await getProject(userId, projectId);
  const name = input.name !== undefined ? requireString(input.name, "name", { min: 2, max: 80 }) : current.name;
  const description = input.description !== undefined ? optionalString(input.description, "description", { max: 2000 }) : current.description;
  await db.run("UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
    name,
    description,
    nowIso(),
    projectId,
    userId,
  ]);
  await logAudit(userId, "project.update", "project", projectId, ip ?? null, { name });
  return getProject(userId, projectId);
}

export async function setProjectArchived(
  userId: string,
  projectId: string,
  archived: boolean,
  meta: { ip?: string | null; source?: string } = {},
): Promise<Project> {
  const db = await ensureMigrated();
  await getProject(userId, projectId);
  const now = nowIso();
  await db.run("UPDATE projects SET status = ?, archived_at = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
    archived ? "archived" : "active",
    archived ? now : null,
    now,
    projectId,
    userId,
  ]);
  await logAudit(userId, archived ? "project.archive" : "project.unarchive", "project", projectId, meta.ip ?? null, {
    source: meta.source ?? "ui",
  });
  return getProject(userId, projectId);
}

export async function deleteProject(userId: string, projectId: string, ip?: string | null): Promise<void> {
  const db = await ensureMigrated();
  await getProject(userId, projectId);
  await db.run("UPDATE intention_threads SET project_id = NULL WHERE project_id = ? AND user_id = ?", [projectId, userId]);
  await db.run("DELETE FROM projects WHERE id = ? AND user_id = ?", [projectId, userId]);
  await logAudit(userId, "project.delete", "project", projectId, ip ?? null, {});
}

export function detectFileKind(name: string): ProjectFileKind {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (ext === "json") return "json";
  if (["md", "markdown", "txt"].includes(ext)) return "markdown";
  if (["ts", "tsx", "js", "jsx", "py", "css", "html", "sql", "sh", "mjs", "cjs"].includes(ext)) return "code";
  return "text";
}

export async function listProjectFiles(userId: string, projectId: string): Promise<ProjectFile[]> {
  const db = await ensureMigrated();
  await getProject(userId, projectId);
  const rows = await db.all<FileRow>(
    "SELECT id, project_id, user_id, name, kind, content, size_bytes, created_at, updated_at FROM project_files WHERE project_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 100",
    [projectId, userId],
  );
  return rows.map(mapFile);
}

export async function addProjectFile(
  userId: string,
  projectId: string,
  input: { name: unknown; content?: unknown; kind?: unknown },
  ip?: string | null,
): Promise<ProjectFile> {
  const db = await ensureMigrated();
  await getProject(userId, projectId);
  const name = requireString(input.name, "name", { min: 1, max: 120 });
  if (/[\\/]/.test(name) || name.includes("..")) throw badRequest("O nome do arquivo não pode conter caminhos.");
  if (typeof input.content !== "string") throw badRequest("O campo conteúdo é obrigatório.");
  const content = input.content;
  if (content.length > 300_000) throw badRequest("O arquivo excede o limite de 300 mil caracteres.");
  const count = await db.get<{ count: number }>("SELECT count(*) AS count FROM project_files WHERE project_id = ? AND user_id = ?", [projectId, userId]);
  if (Number(count?.count ?? 0) >= 60) throw badRequest("Limite de 60 arquivos por projeto atingido.");
  const kind = input.kind !== undefined && input.kind !== "" ? oneOf(input.kind, PROJECT_FILE_KINDS, "kind") : detectFileKind(name);
  const id = crypto.randomUUID();
  const now = nowIso();
  await db.run(
    "INSERT INTO project_files (id, project_id, user_id, name, kind, content, size_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, projectId, userId, name, kind, content, new TextEncoder().encode(content).length, now, now],
  );
  await db.run("UPDATE projects SET updated_at = ? WHERE id = ? AND user_id = ?", [now, projectId, userId]);
  await logAudit(userId, "project.file.add", "project", projectId, ip ?? null, { name, sizeBytes: content.length });
  const row = await db.get<FileRow>(
    "SELECT id, project_id, user_id, name, kind, content, size_bytes, created_at, updated_at FROM project_files WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  return mapFile(row!);
}

export async function getProjectFile(userId: string, projectId: string, fileId: string): Promise<ProjectFile> {
  const db = await ensureMigrated();
  const row = await db.get<FileRow>(
    "SELECT id, project_id, user_id, name, kind, content, size_bytes, created_at, updated_at FROM project_files WHERE id = ? AND project_id = ? AND user_id = ?",
    [fileId, projectId, userId],
  );
  if (!row) throw notFound("Arquivo não encontrado.");
  return mapFile(row);
}

export async function deleteProjectFile(userId: string, projectId: string, fileId: string, ip?: string | null): Promise<void> {
  const db = await ensureMigrated();
  await getProjectFile(userId, projectId, fileId);
  await db.run("DELETE FROM project_files WHERE id = ? AND project_id = ? AND user_id = ?", [fileId, projectId, userId]);
  await logAudit(userId, "project.file.delete", "project", projectId, ip ?? null, { fileId });
}

export interface ProjectActivity {
  id: string;
  action: string;
  createdAt: string;
  metadata: Record<string, unknown>;
}

export async function getProjectActivity(userId: string, projectId: string): Promise<ProjectActivity[]> {
  const db = await ensureMigrated();
  const rows = await db.all<{ id: string; action: string; metadata: string; created_at: string }>(
    "SELECT id, action, metadata, created_at FROM audit_logs WHERE user_id = ? AND resource = 'project' AND resource_id = ? ORDER BY created_at DESC LIMIT 30",
    [userId, projectId],
  );
  return rows.map((row) => {
    let metadata: Record<string, unknown> = {};
    try {
      metadata = JSON.parse(row.metadata || "{}") as Record<string, unknown>;
    } catch {
      metadata = {};
    }
    return { id: row.id, action: row.action, createdAt: row.created_at, metadata };
  });
}
