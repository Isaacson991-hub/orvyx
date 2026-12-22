import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { deriveProjectName } from "@/core/planner";
import { badRequest } from "@/lib/validation";
import { AGENT_MAP, getAgentDefinition, type AgentDefinition, type AgentId } from "./definitions";
import { ApprovalRequiredError, executeTool, type ToolContext, type ToolResult } from "@/tools";

export interface AgentContextItem {
  title: string;
  agentId: string;
  summary: string;
  data?: unknown;
}

export interface AgentRunInput {
  userId: string;
  agentId: string;
  task: string;
  objective?: string;
  previous?: AgentContextItem[];
  toolInvocation?: { toolId: string; input: Record<string, unknown> };
  threadId?: string;
  stepId?: string;
  approved?: boolean;
  source?: "chat" | "thread" | "api";
  ip?: string;
}

export interface AgentRunResult {
  executionId: string;
  agentId: AgentId;
  agentName: string;
  status: "completed" | "failed";
  summary: string;
  data: unknown;
  toolsUsed: string[];
  limitations: string[];
  durationMs: number;
  error?: string;
}

function defaultInvocation(agentId: AgentId, task: string, objective: string): { toolId: string; input: Record<string, unknown> } | null {
  switch (agentId) {
    case "estrategista":
      return { toolId: "planning.decompose", input: { objective: (objective || task).slice(0, 500) } };
    case "construtor": {
      const name = deriveProjectName(objective || task).slice(0, 80);
      return { toolId: "project.structure", input: { name: name.length >= 2 ? name : "Projeto ORVYX" } };
    }
    case "pesquisador":
      return { toolId: "memory.search", input: { query: (objective || task).slice(0, 500), layer: "long_term", limit: 5 } };
    case "curador":
      return { toolId: "memory.search", input: { query: (objective || task).slice(0, 500), layer: "all", limit: 5 } };
    default:
      return null;
  }
}

function previousList(previous: AgentContextItem[]): string {
  if (!previous.length) return "Nenhum resultado anterior.";
  return previous.map((item, index) => `${index + 1}. [${item.agentId}] ${item.title}: ${item.summary}`).join("\n");
}

function reviewPrevious(previous: AgentContextItem[]): { verdict: string; checks: { item: string; status: "ok" | "warn" | "gap"; note: string }[]; attentionPoints: number } {
  const checks: { item: string; status: "ok" | "warn" | "gap"; note: string }[] = [];
  if (!previous.length) {
    checks.push({ item: "Material para revisão", status: "gap", note: "Nenhum resultado anterior foi fornecido ao CRÍTICO." });
    return { verdict: "sem material", checks, attentionPoints: 1 };
  }
  for (const item of previous) {
    if (!item.summary || item.summary.trim().length < 8) {
      checks.push({ item: item.title, status: "gap", note: "Resumo ausente ou muito curto." });
      continue;
    }
    const data = (item.data ?? {}) as Record<string, unknown>;
    const findings = Array.isArray(data.findings) ? (data.findings as { severity?: string }[]) : [];
    const high = findings.filter((f) => f.severity === "high").length;
    const medium = findings.filter((f) => f.severity === "medium").length;
    if (high > 0) {
      checks.push({ item: item.title, status: "warn", note: `${high} achado(s) de severidade alta exigem correção antes de considerar a entrega segura.` });
    } else if (data.verdict === "atenção" || data.verdict === "revisar" || medium > 0) {
      checks.push({ item: item.title, status: "warn", note: "Há pontos de atenção que merecem revisão antes da conclusão." });
    } else if (Array.isArray(data.limitations) && (data.limitations as unknown[]).length > 0) {
      checks.push({ item: item.title, status: "ok", note: "Resultado presente; limitações declaradas foram registradas." });
    } else {
      checks.push({ item: item.title, status: "ok", note: "Resultado presente e com resumo verificável." });
    }
  }
  const attentionPoints = checks.filter((c) => c.status !== "ok").length;
  const verdict = attentionPoints === 0 ? "aprovado" : attentionPoints <= 2 ? "aprovado com ressalvas" : "revisar";
  return { verdict, checks, attentionPoints };
}

function buildBrief(objective: string, previous: AgentContextItem[]): { title: string; sections: { heading: string; items: string[] }[]; note: string } {
  const clean = (objective || "Objetivo não informado").replace(/\s+/g, " ").trim();
  const topic = clean.replace(/^(crie|criar|elabore|elaborar|escreva|escrever|monte|montar|gere|gerar|organize|organizar)\s+(um\s+|uma\s+|o\s+|a\s+)?/i, "").slice(0, 100) || clean.slice(0, 100);
  const previousTitles = previous.map((item) => item.title);
  const sections = [
    { heading: "Abertura", items: [`Contextualizar o tema: ${topic}.`, "Apresentar a ideia central em até três frases."] },
    { heading: "Desenvolvimento", items: previousTitles.length ? previousTitles.map((title, i) => `Tópico ${i + 1}: desdobrar "${title}" com um exemplo e uma implicação prática.`) : ["Tópico 1: conceito principal e por que importa.", "Tópico 2: como aplicar na prática.", "Tópico 3: riscos, limites e cuidados."] },
    { heading: "Fechamento", items: ["Sintetizar os pontos principais.", "Indicar uma próxima ação concreta para o leitor."] },
  ];
  return {
    title: topic.charAt(0).toUpperCase() + topic.slice(1),
    sections,
    note: "Roteiro estrutural gerado por modelo determinístico. Não contém prosa autoral nem fatos externos verificados.",
  };
}

function executorNeedsTool(agentId: AgentId): boolean {
  return agentId === "executor";
}

function logFailedInput(input: AgentRunInput, toolInvocation: { toolId: string; input: Record<string, unknown> } | null) {
  return { task: input.task.slice(0, 1000), objective: input.objective?.slice(0, 500) ?? null, tool: toolInvocation?.toolId ?? null };
}

/**
 * Runs one specialist agent, persists the execution, and returns a structured
 * result. Tool errors become failed results, except approval requirements
 * which bubble up so a Fio de Intenção can pause.
 */
export async function runAgent(input: AgentRunInput): Promise<AgentRunResult> {
  const def = getAgentDefinition(input.agentId);
  if (!def) throw badRequest(`Agente desconhecido: "${input.agentId}".`);
  const db = await ensureMigrated();
  const executionId = crypto.randomUUID();
  const started = Date.now();
  const task = input.task.trim() || "Tarefa sem descrição";
  const objective = (input.objective ?? input.task).trim();
  const previous = input.previous ?? [];
  let invocation: { toolId: string; input: Record<string, unknown> } | null = input.toolInvocation ?? defaultInvocation(def.id, task, objective);
  if (executorNeedsTool(def.id) && !input.toolInvocation) invocation = null;

  const toolsUsed: string[] = [];
  let toolOut: ToolResult | null = null;
  let toolMeta: { executionId: string; durationMs: number } | null = null;

  const finalize = async (
    status: "completed" | "failed",
    summary: string,
    data: unknown,
    limitations: string[],
    error?: string,
  ): Promise<AgentRunResult> => {
    const durationMs = Date.now() - started;
    await db.run(
      "INSERT INTO agent_executions (id, user_id, agent_id, thread_id, step_id, task, status, input, output, error, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        executionId,
        input.userId,
        def.id,
        input.threadId ?? null,
        input.stepId ?? null,
        task.slice(0, 2000),
        status,
        JSON.stringify(logFailedInput(input, invocation)),
        JSON.stringify({ summary, data, toolsUsed, limitations }).slice(0, 70_000),
        error ? error.slice(0, 1000) : null,
        durationMs,
        nowIso(),
      ],
    );
    return { executionId, agentId: def.id, agentName: def.name, status, summary, data, toolsUsed, limitations, durationMs, error };
  };

  try {
    if (invocation) {
      if (!def.tools.includes(invocation.toolId)) {
        throw badRequest(`O agente ${def.name} não está autorizado a usar a ferramenta "${invocation.toolId}".`);
      }
      const ctx: ToolContext = {
        userId: input.userId,
        agentId: def.id,
        threadId: input.threadId,
        stepId: input.stepId,
        approved: input.approved,
        source: input.source ?? (input.threadId ? "thread" : "chat"),
        ip: input.ip,
      };
      const out = await executeTool(invocation.toolId, invocation.input, ctx);
      toolOut = out;
      toolMeta = { executionId: out.executionId, durationMs: out.durationMs };
      toolsUsed.push(invocation.toolId);
    }

    let summary = "";
    let data: unknown = {};
    const limitations: string[] = toolOut?.limitations ? [...toolOut.limitations] : [];

    switch (def.id) {
      case "nucleo": {
        summary = `NÚCLEO coordenou a solicitação: ${task.slice(0, 140)}${task.length > 140 ? "…" : ""}.`;
        data = { objective, delegated: previous.length, note: "Coordenação registrada pelo motor local." };
        break;
      }
      case "estrategista": {
        summary = toolOut?.summary ?? "Plano não gerado.";
        data = toolOut?.data ?? {};
        break;
      }
      case "construtor": {
        summary = toolOut?.summary ?? "Nenhuma ferramenta técnica atribuída.";
        const base = (toolOut?.data ?? {}) as Record<string, unknown>;
        data = {
          ...base,
          recommendation:
            input.toolInvocation?.toolId === "project.create"
              ? "Projeto registrado. Use o blueprint técnico para definir a estrutura antes de implementar."
              : "Comece pela menor entrega vertical verificável: dados, regra e interface funcionando de ponta a ponta.",
        };
        break;
      }
      case "critico": {
        if (toolOut && invocation?.toolId === "code.static_analysis") {
          const analysis = toolOut.data as { verdict?: string; findings?: { severity: string }[] };
          const high = (analysis.findings ?? []).filter((f) => f.severity === "high").length;
          const review = high > 0
            ? "Priorize os achados de severidade alta antes de publicar. Corrija segredos, execução dinâmica e SQL concatenado primeiro."
            : "Nenhum achado de severidade alta foi detectado pelas regras estáticas. Ainda assim, execute testes e revisão humana.";
          summary = `${toolOut.summary} ${review}`;
          data = { analysis: toolOut.data, review };
        } else {
          const review = reviewPrevious(previous);
          summary = `Revisão concluída: ${previous.length} item(ns) analisado(s), ${review.attentionPoints} ponto(s) de atenção. Veredito: ${review.verdict}.`;
          data = {
            verdict: review.verdict,
            checks: review.checks,
            limitations: ["Revisão baseada nos resumos e dados estruturados dos passos anteriores; não executa testes."],
          };
          limitations.push("Revisão de consistência por regras; não substitui testes automatizados.");
        }
        break;
      }
      case "criador": {
        if (toolOut && invocation?.toolId === "document.organize") {
          summary = toolOut.summary;
          data = toolOut.data;
        } else {
          const brief = buildBrief(objective, previous);
          summary = `Estrutura de conteúdo criada para "${brief.title}": ${brief.sections.length} seções e ${brief.sections.reduce((acc, s) => acc + s.items.length, 0)} tópicos norteadores.`;
          data = brief;
          limitations.push(brief.note);
        }
        break;
      }
      case "pesquisador": {
        const payload = (toolOut?.data ?? {}) as { count?: number; results?: { id: string; content: string; layer: string; score?: number; importance: number }[] };
        const results = payload.results ?? [];
        const lines = results.slice(0, 4).map((r, i) => `${i + 1}. [${r.layer}] ${r.content.slice(0, 180)}${r.content.length > 180 ? "…" : ""}`);
        summary = results.length
          ? `Pesquisa interna encontrou ${results.length} registro(s) na memória autorizada: ${lines.join(" ")}`
          : "Pesquisa interna não encontrou registros na memória para este objetivo. Nenhuma fonte externa foi consultada.";
        data = {
          verified: results.map((r) => ({ id: r.id, layer: r.layer, snippet: r.content.slice(0, 300), score: r.score ?? null })),
          unverified: ["Nenhuma fonte da internet foi consultada; afirmações externas continuam não verificadas."],
          count: results.length,
        };
        limitations.push("Pesquisa restrita à memória e aos projetos do próprio usuário.");
        break;
      }
      case "analista": {
        if (toolOut) {
          summary = toolOut.summary;
          data = toolOut.data;
        } else {
          summary = "Nenhum conjunto de dados foi atribuído a esta etapa. Forneça um CSV, JSON ou expressão matemática para análise real.";
          data = { needsInput: true };
          limitations.push("O ANALISTA só processa dados fornecidos explicitamente.");
        }
        break;
      }
      case "executor": {
        if (toolOut) {
          summary = toolOut.summary;
          data = toolOut.data;
        } else {
          summary = "Nenhuma ferramenta foi atribuída a esta execução. O EXECUTOR só age por ferramentas registradas e autorizadas.";
          data = { needsTool: true };
          limitations.push("Não há execução de shell, sistema de arquivos ou rede arbitrária.");
        }
        break;
      }
      case "curador": {
        const payload = (toolOut?.data ?? {}) as Record<string, unknown>;
        if (invocation?.toolId === "memory.save") {
          summary = toolOut?.summary ?? "Memória não salva.";
          data = payload;
        } else if (invocation?.toolId === "memory.delete" || invocation?.toolId === "memory.update" || invocation?.toolId === "memory.list") {
          summary = toolOut?.summary ?? "Operação de memória concluída.";
          data = payload;
        } else {
          const results = (payload.results as { content: string; layer: string; id: string }[] | undefined) ?? [];
          summary = results.length
            ? `CURADOR recuperou ${results.length} memória(s) relevante(s) para o contexto.`
            : "CURADOR não encontrou memórias relevantes para o contexto.";
          data = { results };
        }
        break;
      }
    }

    if (toolMeta) {
      data = { ...(data as Record<string, unknown>), _tool: { id: invocation?.toolId, executionId: toolMeta.executionId, durationMs: toolMeta.durationMs } };
    }
    return await finalize("completed", summary, data, Array.from(new Set(limitations.filter(Boolean))));
  } catch (error) {
    if (error instanceof ApprovalRequiredError) {
      await finalize("failed", "Execução aguardando aprovação humana.", {}, [], error.message);
      throw error;
    }
    const message = error instanceof Error ? error.message : "Falha inesperada no agente.";
    return await finalize("failed", `Falha em ${def.name}: ${message}`, { error: message }, [], message);
  }
}

/** Runs several agents in parallel with independent logs. */
export async function runAgents(inputs: AgentRunInput[]): Promise<AgentRunResult[]> {
  return Promise.all(inputs.map((input) => runAgent(input)));
}

export { AGENT_MAP, getAgentDefinition };
export type { AgentDefinition };
