import { deleteMemory, listMemories, MEMORY_LAYERS, searchMemory, saveMemory, updateMemory } from "@/memory/memory";
import { badRequest, oneOf } from "@/lib/validation";
import { registerTool } from "./registry";

registerTool({
  id: "memory.save",
  name: "Salvar memória",
  category: "memory",
  description: "Grava uma informação nas camadas de memória. Conteúdo idêntico na mesma camada é deduplicado.",
  inputSchema: [
    { name: "content", type: "string", description: "Informação a guardar.", required: true, minLength: 2, maxLength: 20_000 },
    { name: "layer", type: "enum", description: "Camada de memória.", enumValues: MEMORY_LAYERS, default: "long_term" },
    { name: "kind", type: "string", description: "Classificação curta (ex.: preference, project, note).", maxLength: 40, default: "note" },
    { name: "importance", type: "integer", description: "Importância de 1 a 5.", min: 1, max: 5, default: 3 },
    { name: "source", type: "string", description: "Origem do registro.", maxLength: 120 },
  ],
  risk: "low",
  allowedAgents: ["curador", "executor"],
  async execute(input, ctx) {
    const layer = oneOf(input.layer, MEMORY_LAYERS, "layer", "long_term");
    const { memory, deduplicated } = await saveMemory(ctx.userId, {
      layer,
      kind: input.kind,
      content: input.content,
      importance: input.importance,
      source: typeof input.source === "string" && input.source ? input.source : ctx.agentId ? `agent:${ctx.agentId}` : "tool",
    });
    return {
      summary: deduplicated ? "Registro já existia e foi atualizado (sem duplicação)." : "Memória salva.",
      data: { id: memory.id, layer: memory.layer, kind: memory.kind, importance: memory.importance, deduplicated, updatedAt: memory.updatedAt },
    };
  },
});

registerTool({
  id: "memory.search",
  name: "Buscar na memória",
  category: "memory",
  description: "Busca registros do próprio usuário por relevância (sobreposição de termos, frase e importância).",
  inputSchema: [
    { name: "query", type: "string", description: "Termos de busca.", required: true, minLength: 1, maxLength: 500 },
    { name: "layer", type: "enum", description: "Camada (ou todas).", enumValues: ["all", ...MEMORY_LAYERS], default: "all" },
    { name: "limit", type: "integer", description: "Máximo de resultados (1 a 25).", min: 1, max: 25, default: 6 },
  ],
  risk: "low",
  allowedAgents: ["curador", "pesquisador", "executor"],
  async execute(input, ctx) {
    const results = await searchMemory(ctx.userId, String(input.query), {
      layer: input.layer as "all" | (typeof MEMORY_LAYERS)[number],
      limit: Number(input.limit ?? 6),
    });
    return {
      summary: results.length ? `${results.length} memória(s) relevante(s) encontrada(s).` : "Nenhuma memória relevante encontrada para esta busca.",
      data: { query: input.query, count: results.length, results },
      limitations: ["Busca lexical por palavras e frase; não há busca semântica por embeddings."],
    };
  },
});

registerTool({
  id: "memory.list",
  name: "Listar memórias",
  category: "memory",
  description: "Lista registros de memória do próprio usuário, filtrando por camada.",
  inputSchema: [{ name: "layer", type: "enum", description: "Camada (ou todas).", enumValues: ["all", ...MEMORY_LAYERS], default: "all" }],
  risk: "low",
  allowedAgents: ["curador", "executor"],
  async execute(input, ctx) {
    const layer = input.layer as "all" | (typeof MEMORY_LAYERS)[number];
    const rows = await listMemories(ctx.userId, { layer: layer ?? "all", limit: 100 });
    return {
      summary: `${rows.length} memória(s) listada(s).`,
      data: { count: rows.length, memories: rows.map((m) => ({ id: m.id, layer: m.layer, kind: m.kind, content: m.content.slice(0, 500), importance: m.importance, updatedAt: m.updatedAt })) },
    };
  },
});

registerTool({
  id: "memory.update",
  name: "Atualizar memória",
  category: "memory",
  description: "Atualiza conteúdo, classificação ou importância de uma memória do próprio usuário.",
  inputSchema: [
    { name: "id", type: "string", description: "ID da memória.", required: true, minLength: 8, maxLength: 80 },
    { name: "content", type: "string", description: "Novo conteúdo.", maxLength: 20_000 },
    { name: "importance", type: "integer", description: "Nova importância (1 a 5).", min: 1, max: 5 },
    { name: "kind", type: "string", description: "Nova classificação.", maxLength: 40 },
  ],
  risk: "low",
  allowedAgents: ["curador", "executor"],
  async execute(input, ctx) {
    const memory = await updateMemory(ctx.userId, String(input.id), {
      content: input.content,
      importance: input.importance,
      kind: input.kind,
    });
    return { summary: "Memória atualizada.", data: { id: memory.id, layer: memory.layer, kind: memory.kind, importance: memory.importance, updatedAt: memory.updatedAt } };
  },
});

registerTool({
  id: "memory.delete",
  name: "Excluir memória",
  category: "memory",
  description: "Exclui uma memória do próprio usuário. Em Fios de Intenção exige aprovação humana.",
  inputSchema: [{ name: "id", type: "string", description: "ID da memória.", required: true, minLength: 8, maxLength: 80 }],
  risk: "high",
  requiresApprovalInThread: true,
  allowedAgents: ["curador", "executor"],
  async execute(input, ctx) {
    if (!input.id) throw badRequest("Informe o ID da memória.");
    await deleteMemory(ctx.userId, String(input.id));
    return { summary: "Memória excluída.", data: { id: input.id, deleted: true } };
  },
});
