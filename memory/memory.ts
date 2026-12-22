import { ensureMigrated } from "@/database";
import { addDaysIso, nowIso } from "@/database/types";
import { badRequest, notFound, oneOf } from "@/lib/validation";

export const MEMORY_LAYERS = ["short_term", "long_term", "operational"] as const;
export type MemoryLayer = (typeof MEMORY_LAYERS)[number];

const LAYER_LIMITS: Record<MemoryLayer, number> = {
  short_term: 60,
  long_term: 500,
  operational: 300,
};

export const LAYER_LABELS: Record<MemoryLayer, string> = {
  short_term: "Curto prazo",
  long_term: "Longo prazo",
  operational: "Operacional",
};

export interface MemoryRecord {
  id: string;
  userId: string;
  layer: MemoryLayer;
  kind: string;
  content: string;
  source: string;
  importance: number;
  accessCount: number;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  score?: number;
}

interface MemoryRow {
  id: string;
  user_id: string;
  layer: string;
  kind: string;
  content: string;
  source: string;
  importance: number;
  access_count: number;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: MemoryRow): MemoryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    layer: row.layer as MemoryLayer,
    kind: row.kind,
    content: row.content,
    source: row.source,
    importance: Number(row.importance),
    accessCount: Number(row.access_count),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const STOP_WORDS = new Set(
  "a o e é de da do das dos em no na nos nas um uma uns umas para por com sem que se não mais como ao aos à às foi ser são está estão seu sua seus suas pelo pela pelos pelas entre também já muito quando onde qual quais isso isto este esta esse essa the of and to in is for on with".split(
    " ",
  ),
);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function normalizeKind(kind: unknown): string {
  if (typeof kind !== "string" || !kind.trim()) return "note";
  const clean = kind.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
  return clean || "note";
}

function clampImportance(value: unknown, fallback = 3): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(5, Math.max(1, Math.round(num)));
}

async function enforceLimits(userId: string, layer: MemoryLayer): Promise<void> {
  const db = await ensureMigrated();
  const now = nowIso();
  await db.run("DELETE FROM memories WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?", [userId, now]);
  const limit = LAYER_LIMITS[layer];
  await db.run(
    `DELETE FROM memories
     WHERE user_id = ? AND layer = ?
       AND id NOT IN (
         SELECT id FROM memories WHERE user_id = ? AND layer = ?
         ORDER BY importance DESC, updated_at DESC LIMIT ?
       )`,
    [userId, layer, userId, layer, limit],
  );
}

export interface SaveMemoryInput {
  layer?: unknown;
  kind?: unknown;
  content: unknown;
  source?: unknown;
  importance?: unknown;
  expiresAt?: unknown;
  allowEmpty?: boolean;
}

export async function saveMemory(
  userId: string,
  input: SaveMemoryInput,
): Promise<{ memory: MemoryRecord; deduplicated: boolean }> {
  const db = await ensureMigrated();
  const layer = oneOf(input.layer, MEMORY_LAYERS, "layer", "long_term");
  if (typeof input.content !== "string" || !input.content.trim()) {
    throw badRequest("O conteúdo da memória não pode ficar vazio.");
  }
  const content = input.content.trim().slice(0, 20_000);
  const source = (typeof input.source === "string" && input.source.trim() ? input.source.trim() : "manual").slice(0, 120);
  const now = nowIso();
  const existing = await db.get<MemoryRow>(
    "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE user_id = ? AND layer = ? AND lower(trim(content)) = lower(?) LIMIT 1",
    [userId, layer, content],
  );
  if (existing) {
    const importance = Math.max(Number(existing.importance), clampImportance(input.importance));
    await db.run("UPDATE memories SET importance = ?, updated_at = ?, expires_at = COALESCE(?, expires_at) WHERE id = ? AND user_id = ?", [
      importance,
      now,
      typeof input.expiresAt === "string" ? input.expiresAt : null,
      existing.id,
      userId,
    ]);
    const updated = await db.get<MemoryRow>(
      "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE id = ? AND user_id = ?",
      [existing.id, userId],
    );
    return { memory: mapRow(updated ?? existing), deduplicated: true };
  }
  const id = crypto.randomUUID();
  const importance = clampImportance(input.importance);
  const kind = normalizeKind(input.kind);
  const expiresAt = typeof input.expiresAt === "string" && input.expiresAt ? input.expiresAt : null;
  await db.run(
    "INSERT INTO memories (id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
    [id, userId, layer, kind, content, source, importance, expiresAt, now, now],
  );
  await enforceLimits(userId, layer);
  const saved = await db.get<MemoryRow>(
    "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  return { memory: mapRow(saved!), deduplicated: false };
}

/** Keeps one short-term context row per conversation with the latest window. */
export async function saveShortTermContext(userId: string, conversationId: string, content: string): Promise<MemoryRecord> {
  const db = await ensureMigrated();
  const source = `conversation:${conversationId}`;
  const now = nowIso();
  const existing = await db.get<MemoryRow>(
    "SELECT id FROM memories WHERE user_id = ? AND layer = 'short_term' AND source = ? LIMIT 1",
    [userId, source],
  );
  const limited = content.trim().slice(0, 5000);
  if (existing) {
    await db.run("UPDATE memories SET content = ?, kind = 'conversation', importance = 2, expires_at = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
      limited,
      addDaysIso(7),
      now,
      existing.id,
      userId,
    ]);
    const row = await db.get<MemoryRow>(
      "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE id = ? AND user_id = ?",
      [existing.id, userId],
    );
    return mapRow(row!);
  }
  const { memory } = await saveMemory(userId, {
    layer: "short_term",
    kind: "conversation",
    content: limited,
    source,
    importance: 2,
    expiresAt: addDaysIso(7),
  });
  return memory;
}

export interface SearchOptions {
  layer?: MemoryLayer | "all";
  limit?: number;
}

export async function searchMemory(userId: string, query: string, options: SearchOptions = {}): Promise<MemoryRecord[]> {
  const db = await ensureMigrated();
  const limit = Math.min(Math.max(options.limit ?? 6, 1), 25);
  const layer = options.layer ?? "all";
  const params: unknown[] = [userId, nowIso()];
  let sql = "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)";
  if (layer !== "all") {
    sql += " AND layer = ?";
    params.push(layer);
  }
  sql += " ORDER BY updated_at DESC LIMIT 500";
  const rows = (await db.all<MemoryRow>(sql, params)).map(mapRow);
  const queryTokens = Array.from(new Set(tokens(query)));
  let ranked: MemoryRecord[];
  if (!queryTokens.length) {
    ranked = rows.sort((a, b) => b.importance - a.importance || b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
  } else {
    const normalizedQuery = query.toLowerCase().trim();
    const scored: MemoryRecord[] = [];
    for (const row of rows) {
      const rowTokens = new Set(tokens(`${row.content} ${row.kind}`));
      const overlap = queryTokens.filter((token) => rowTokens.has(token)).length;
      if (!overlap) continue;
      const phraseBonus = row.content.toLowerCase().includes(normalizedQuery) ? 4 : 0;
      const score = (overlap / queryTokens.length) * 6 + phraseBonus + row.importance * 0.4;
      scored.push({ ...row, score: Number(score.toFixed(3)) });
    }
    ranked = scored
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.importance - a.importance || b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  }
  for (const row of ranked) {
    await db.run("UPDATE memories SET access_count = access_count + 1 WHERE id = ? AND user_id = ?", [row.id, userId]);
  }
  return ranked;
}

export async function listMemories(
  userId: string,
  options: { layer?: MemoryLayer | "all"; limit?: number } = {},
): Promise<MemoryRecord[]> {
  const db = await ensureMigrated();
  await db.run("DELETE FROM memories WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?", [userId, nowIso()]);
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 500);
  const layer = options.layer ?? "all";
  const params: unknown[] = [userId];
  let sql = "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE user_id = ?";
  if (layer !== "all") {
    sql += " AND layer = ?";
    params.push(layer);
  }
  sql += " ORDER BY updated_at DESC LIMIT ?";
  params.push(limit);
  return (await db.all<MemoryRow>(sql, params)).map(mapRow);
}

export async function updateMemory(
  userId: string,
  id: string,
  patch: { content?: unknown; importance?: unknown; kind?: unknown; layer?: unknown },
): Promise<MemoryRecord> {
  const db = await ensureMigrated();
  const current = await db.get<MemoryRow>(
    "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (!current) throw notFound("Memória não encontrada.");
  const content = patch.content !== undefined ? String(patch.content).trim().slice(0, 20_000) : current.content;
  if (!content) throw badRequest("O conteúdo da memória não pode ficar vazio.");
  const importance = patch.importance !== undefined ? clampImportance(patch.importance) : Number(current.importance);
  const kind = patch.kind !== undefined ? normalizeKind(patch.kind) : current.kind;
  const layer = patch.layer !== undefined ? oneOf(patch.layer, MEMORY_LAYERS, "layer") : (current.layer as MemoryLayer);
  await db.run("UPDATE memories SET content = ?, importance = ?, kind = ?, layer = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
    content,
    importance,
    kind,
    layer,
    nowIso(),
    id,
    userId,
  ]);
  const updated = await db.get<MemoryRow>(
    "SELECT id, user_id, layer, kind, content, source, importance, access_count, expires_at, created_at, updated_at FROM memories WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  return mapRow(updated!);
}

export async function deleteMemory(userId: string, id: string): Promise<void> {
  const db = await ensureMigrated();
  const result = await db.run("DELETE FROM memories WHERE id = ? AND user_id = ?", [id, userId]);
  if (!result.changes) throw notFound("Memória não encontrada.");
}

export async function clearMemories(userId: string, layer?: MemoryLayer): Promise<number> {
  const db = await ensureMigrated();
  const result = layer
    ? await db.run("DELETE FROM memories WHERE user_id = ? AND layer = ?", [userId, layer])
    : await db.run("DELETE FROM memories WHERE user_id = ?", [userId]);
  return result.changes;
}

export async function memoryStats(userId: string): Promise<Record<MemoryLayer | "total", number>> {
  const db = await ensureMigrated();
  const rows = await db.all<{ layer: string; count: number }>("SELECT layer, count(*) AS count FROM memories WHERE user_id = ? GROUP BY layer", [userId]);
  const stats: Record<MemoryLayer | "total", number> = { short_term: 0, long_term: 0, operational: 0, total: 0 };
  for (const row of rows) {
    if ((MEMORY_LAYERS as readonly string[]).includes(row.layer)) {
      stats[row.layer as MemoryLayer] = Number(row.count);
      stats.total += Number(row.count);
    }
  }
  return stats;
}
