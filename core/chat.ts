import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { logAudit } from "@/lib/audit";
import { getUserSettings } from "@/lib/settings";
import { badRequest, notFound, oneOf, optionalString } from "@/lib/validation";
import { saveShortTermContext } from "@/memory/memory";
import { processWithEngine, type EngineResult } from "./engine";

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  lastMessage?: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  provider: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
  last_message?: string | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  metadata: string;
  created_at: string;
}

function parseMetadata(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    provider: row.provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: row.message_count !== undefined ? Number(row.message_count) : undefined,
    lastMessage: row.last_message ?? null,
  };
}

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
    metadata: parseMetadata(row.metadata),
    createdAt: row.created_at,
  };
}

function provisionalTitle(message: string): string {
  const firstLine = message.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  if (!firstLine) return "Nova conversa";
  return firstLine.length > 64 ? `${firstLine.slice(0, 61)}...` : firstLine;
}

export function makeConversationTitle(message: string): string {
  return provisionalTitle(message);
}

export async function listConversations(userId: string, limit = 60): Promise<Conversation[]> {
  const db = await ensureMigrated();
  const rows = await db.all<ConversationRow>(
    `SELECT c.id, c.user_id, c.title, c.provider, c.created_at, c.updated_at,
       (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.user_id = c.user_id) AS message_count,
       (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.user_id = c.user_id ORDER BY m.created_at DESC LIMIT 1) AS last_message
     FROM conversations c WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT ?`,
    [userId, Math.min(Math.max(limit, 1), 200)],
  );
  return rows.map(mapConversation);
}

export async function createConversation(userId: string, title?: unknown): Promise<Conversation> {
  const db = await ensureMigrated();
  const cleanTitle = optionalString(title, "title", { max: 100 }) || "Nova conversa";
  const id = crypto.randomUUID();
  const now = nowIso();
  await db.run("INSERT INTO conversations (id, user_id, title, provider, created_at, updated_at) VALUES (?, ?, ?, 'auto', ?, ?)", [id, userId, cleanTitle, now, now]);
  return { id, userId, title: cleanTitle, provider: "auto", createdAt: now, updatedAt: now, messageCount: 0, lastMessage: null };
}

export async function getConversation(userId: string, conversationId: string): Promise<Conversation> {
  const db = await ensureMigrated();
  const row = await db.get<ConversationRow>(
    `SELECT c.id, c.user_id, c.title, c.provider, c.created_at, c.updated_at,
       (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.user_id = c.user_id) AS message_count,
       (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.user_id = c.user_id ORDER BY m.created_at DESC LIMIT 1) AS last_message
     FROM conversations c WHERE c.id = ? AND c.user_id = ?`,
    [conversationId, userId],
  );
  if (!row) throw notFound("Conversa não encontrada.");
  return mapConversation(row);
}

export async function getConversationMessages(userId: string, conversationId: string, limit = 200): Promise<ChatMessage[]> {
  const db = await ensureMigrated();
  await getConversation(userId, conversationId);
  const rows = await db.all<MessageRow>(
    `SELECT id, conversation_id, role, content, metadata, created_at FROM (
       SELECT id, conversation_id, role, content, metadata, created_at FROM messages
       WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?
     ) AS recent ORDER BY created_at ASC`,
    [conversationId, userId, Math.min(Math.max(limit, 1), 500)],
  );
  return rows.map(mapMessage);
}

export async function renameConversation(userId: string, conversationId: string, title: string): Promise<Conversation> {
  const db = await ensureMigrated();
  await getConversation(userId, conversationId);
  const clean = title.trim().slice(0, 100) || "Nova conversa";
  await db.run("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?", [clean, nowIso(), conversationId, userId]);
  return getConversation(userId, conversationId);
}

export async function deleteConversation(userId: string, conversationId: string, ip?: string | null): Promise<void> {
  const db = await ensureMigrated();
  await getConversation(userId, conversationId);
  await db.run("UPDATE intention_threads SET conversation_id = NULL WHERE conversation_id = ? AND user_id = ?", [conversationId, userId]);
  const result = await db.run("DELETE FROM conversations WHERE id = ? AND user_id = ?", [conversationId, userId]);
  if (!result.changes) throw notFound("Conversa não encontrada.");
  await db.run("DELETE FROM memories WHERE user_id = ? AND layer = 'short_term' AND source = ?", [userId, `conversation:${conversationId}`]);
  await logAudit(userId, "conversation.delete", "conversation", conversationId, ip ?? null, {});
}

export interface SendMessageInput {
  conversationId?: string | null;
  message: string;
  provider?: string | null;
  signal?: AbortSignal;
  ip?: string;
}

export interface SendMessageResult {
  conversation: Conversation;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  result: EngineResult;
}

export async function sendMessage(userId: string, input: SendMessageInput): Promise<SendMessageResult> {
  const db = await ensureMigrated();
  const message = input.message.trim();
  if (!message) throw badRequest("A mensagem não pode ficar vazia.");
  if (message.length > 40_000) throw badRequest("A mensagem excede o limite de 40 mil caracteres.");
  const requestedProvider = oneOf(input.provider, ["auto", "local_first", "local", "gemini", "groq", "openrouter"] as const, "provider", "auto");

  let conversationId = input.conversationId || "";
  if (conversationId) {
    const existing = await db.get<{ id: string; title: string }>("SELECT id, title FROM conversations WHERE id = ? AND user_id = ?", [conversationId, userId]);
    if (!existing) throw notFound("Conversa não encontrada.");
  } else {
    const created = await createConversation(userId, "Nova conversa");
    conversationId = created.id;
  }

  const priorRows = await db.all<MessageRow>(
    `SELECT id, conversation_id, role, content, metadata, created_at FROM (
       SELECT id, conversation_id, role, content, metadata, created_at FROM messages
       WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 12
     ) AS recent ORDER BY created_at ASC`,
    [conversationId, userId],
  );
  const prior = priorRows.map(mapMessage);
  const isFirst = prior.length === 0;
  const now = nowIso();
  const userMessageId = crypto.randomUUID();
  await db.run("INSERT INTO messages (id, conversation_id, user_id, role, content, metadata, created_at) VALUES (?, ?, ?, 'user', ?, '{}', ?)", [
    userMessageId,
    conversationId,
    userId,
    message,
    now,
  ]);

  const settings = await getUserSettings(userId);
  let result: EngineResult;
  try {
    result = await processWithEngine({
      userId,
      message,
      conversationId,
      provider: requestedProvider,
      memoryEnabled: settings.memoryEnabled,
      history: prior.map((m) => ({ role: m.role, content: m.content })),
      signal: input.signal,
      ip: input.ip,
    });
  } catch (error) {
    // Remove the orphan user message only when the request failed before producing any state.
    // Threads/projects created before an unexpected error are preserved.
    try {
      await db.run("DELETE FROM messages WHERE id = ? AND user_id = ?", [userMessageId, userId]);
    } catch {
      // Best effort: keep the original error.
    }
    throw error;
  }

  const assistantId = crypto.randomUUID();
  const assistantAt = nowIso();
  const metadata: Record<string, unknown> = {
    provider: result.provider,
    model: result.model,
    intent: result.intent,
    structured: result.structured ?? null,
    agents: result.agents,
    toolsUsed: result.toolsUsed,
    threadId: result.threadId ?? null,
    limitations: result.limitations ?? [],
    notice: result.notice ?? null,
    fallbackFrom: result.fallbackFrom ?? null,
    totalTokens: result.totalTokens ?? null,
    routing: result.routing ?? null,
  };
  await db.run("INSERT INTO messages (id, conversation_id, user_id, role, content, metadata, created_at) VALUES (?, ?, ?, 'assistant', ?, ?, ?)", [
    assistantId,
    conversationId,
    userId,
    result.reply,
    JSON.stringify(metadata),
    assistantAt,
  ]);

  const title = isFirst ? provisionalTitle(message) : (await db.get<{ title: string }>("SELECT title FROM conversations WHERE id = ? AND user_id = ?", [conversationId, userId]))?.title || "Nova conversa";
  await db.run("UPDATE conversations SET title = ?, provider = ?, updated_at = ? WHERE id = ? AND user_id = ?", [title, result.provider, assistantAt, conversationId, userId]);

  if (settings.memoryEnabled) {
    const contextLines = [
      ...prior.slice(-8).map((m) => `${m.role === "user" ? "Usuário" : "ORVYX"}: ${m.content}`),
      `Usuário: ${message}`,
      `ORVYX: ${result.reply}`,
    ];
    const context = contextLines.join("\n").slice(-5000);
    try {
      await saveShortTermContext(userId, conversationId, context);
    } catch (error) {
      console.error("[orvyx:memory:short-term]", error);
    }
  }

  const conversation = await getConversation(userId, conversationId);
  return {
    conversation,
    userMessage: { id: userMessageId, conversationId, role: "user", content: message, metadata: {}, createdAt: now },
    assistantMessage: { id: assistantId, conversationId, role: "assistant", content: result.reply, metadata, createdAt: assistantAt },
    result,
  };
}
