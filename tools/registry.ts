import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { badRequest, forbidden } from "@/lib/validation";
import { ApprovalRequiredError, ToolContext, ToolDefinition, ToolField, ToolResult } from "./types";

const registry = new Map<string, ToolDefinition>();

export function registerTool(definition: ToolDefinition): void {
  if (registry.has(definition.id)) throw new Error(`Ferramenta duplicada: ${definition.id}`);
  registry.set(definition.id, definition);
}

export function getTool(toolId: string): ToolDefinition | undefined {
  return registry.get(toolId);
}

export function listTools(): ToolDefinition[] {
  return Array.from(registry.values());
}

export function publicTool(definition: ToolDefinition) {
  return {
    id: definition.id,
    name: definition.name,
    category: definition.category,
    description: definition.description,
    inputSchema: definition.inputSchema,
    risk: definition.risk,
    requiresApprovalInThread: Boolean(definition.requiresApprovalInThread),
    allowedAgents: definition.allowedAgents ?? null,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateField(field: ToolField, value: unknown): unknown {
  if (field.type === "string") {
    if (typeof value !== "string") throw badRequest(`O campo "${field.name}" deve ser texto.`);
    const min = field.minLength ?? 0;
    const max = field.maxLength ?? 20_000;
    if (value.length < min) throw badRequest(`O campo "${field.name}" precisa de pelo menos ${min} caractere(s).`);
    if (value.length > max) throw badRequest(`O campo "${field.name}" aceita no máximo ${max} caracteres.`);
    return value;
  }
  if (field.type === "integer" || field.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) throw badRequest(`O campo "${field.name}" deve ser numérico.`);
    if (field.type === "integer" && !Number.isInteger(value)) throw badRequest(`O campo "${field.name}" deve ser inteiro.`);
    if (field.min !== undefined && value < field.min) throw badRequest(`O campo "${field.name}" deve ser >= ${field.min}.`);
    if (field.max !== undefined && value > field.max) throw badRequest(`O campo "${field.name}" deve ser <= ${field.max}.`);
    return value;
  }
  if (field.type === "boolean") {
    if (typeof value !== "boolean") throw badRequest(`O campo "${field.name}" deve ser booleano.`);
    return value;
  }
  if (field.type === "enum") {
    if (typeof value !== "string" || !(field.enumValues ?? []).includes(value)) {
      throw badRequest(`O campo "${field.name}" deve ser um de: ${(field.enumValues ?? []).join(", ")}.`);
    }
    return value;
  }
  if (field.type === "object") {
    if (!isPlainObject(value)) throw badRequest(`O campo "${field.name}" deve ser um objeto.`);
    return value;
  }
  if (field.type === "array") {
    if (!Array.isArray(value)) throw badRequest(`O campo "${field.name}" deve ser uma lista.`);
    if (value.length > 5000) throw badRequest(`O campo "${field.name}" aceita no máximo 5000 itens.`);
    return value;
  }
  throw badRequest(`Tipo de campo não suportado: ${field.type}.`);
}

export function validateToolInput(definition: ToolDefinition, raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw)) throw badRequest("A entrada da ferramenta deve ser um objeto JSON.");
  const fields = new Map(definition.inputSchema.map((field) => [field.name, field]));
  for (const key of Object.keys(raw)) {
    if (!fields.has(key)) throw badRequest(`Campo desconhecido "${key}" para a ferramenta ${definition.id}.`);
  }
  const clean: Record<string, unknown> = {};
  for (const field of definition.inputSchema) {
    const value = raw[field.name];
    if (value === undefined || value === null) {
      if (field.required) throw badRequest(`O campo "${field.name}" é obrigatório na ferramenta ${definition.id}.`);
      if (field.default !== undefined) clean[field.name] = field.default;
      continue;
    }
    clean[field.name] = validateField(field, value);
  }
  return clean;
}

function safeJson(value: unknown, max = 60_000): string {
  try {
    const text = JSON.stringify(value ?? {});
    return text.length > max ? JSON.stringify({ truncated: true, preview: text.slice(0, max) }) : text;
  } catch {
    return "{}";
  }
}

export interface ToolExecutionOutcome extends ToolResult {
  executionId: string;
  durationMs: number;
  toolId: string;
}

export async function executeTool(toolId: string, rawInput: unknown, ctx: ToolContext, opts: { skipLog?: boolean } = {}): Promise<ToolExecutionOutcome> {
  const definition = getTool(toolId);
  if (!definition) throw badRequest(`Ferramenta não registrada: "${toolId}".`);
  if (ctx.agentId && definition.allowedAgents && !definition.allowedAgents.includes(ctx.agentId)) {
    throw forbidden(`O agente "${ctx.agentId}" não tem permissão para usar a ferramenta "${toolId}".`);
  }
  const input = validateToolInput(definition, rawInput);
  if (definition.requiresApprovalInThread && ctx.threadId && !ctx.approved) {
    throw new ApprovalRequiredError(definition.id);
  }
  const db = await ensureMigrated();
  const started = Date.now();
  const executionId = crypto.randomUUID();
  try {
    const result = await definition.execute(input, ctx);
    const durationMs = Date.now() - started;
    if (!opts.skipLog) {
      await db.run(
        "INSERT INTO tool_executions (id, user_id, thread_id, step_id, agent_id, tool_id, input, output, status, error, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'success', NULL, ?, ?)",
        [
          executionId,
          ctx.userId,
          ctx.threadId ?? null,
          ctx.stepId ?? null,
          ctx.agentId ?? null,
          toolId,
          safeJson(input, 30_000),
          safeJson({ summary: result.summary, data: result.data }, 60_000),
          durationMs,
          nowIso(),
        ],
      );
    }
    return { ...result, executionId, durationMs, toolId };
  } catch (error) {
    const durationMs = Date.now() - started;
    if (!opts.skipLog) {
      const message = error instanceof Error ? error.message : "Falha na ferramenta.";
      await db.run(
        "INSERT INTO tool_executions (id, user_id, thread_id, step_id, agent_id, tool_id, input, output, status, error, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '{}', 'error', ?, ?, ?)",
        [executionId, ctx.userId, ctx.threadId ?? null, ctx.stepId ?? null, ctx.agentId ?? null, toolId, safeJson(input, 30_000), message.slice(0, 1000), durationMs, nowIso()],
      );
    }
    throw error;
  }
}
