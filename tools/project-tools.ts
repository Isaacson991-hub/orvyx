import { createBlueprint, inferKind, type BlueprintKind } from "@/core/blueprint";
import { badRequest } from "@/lib/validation";
import { createProject, listProjects, setProjectArchived } from "@/projects/projects";
import { registerTool } from "./registry";

registerTool({
  id: "project.structure",
  name: "Blueprint de projeto",
  category: "projects",
  description: "Gera estrutura de pastas, stack sugerida e primeiros passos para um projeto. Não escreve arquivos no disco.",
  inputSchema: [
    { name: "name", type: "string", description: "Nome do projeto.", required: true, minLength: 2, maxLength: 80 },
    { name: "kind", type: "enum", description: "Tipo de projeto (inferido se omitido).", enumValues: ["web", "api", "cli", "mobile", "generic"] },
  ],
  risk: "low",
  allowedAgents: ["construtor", "executor"],
  async execute(input) {
    const blueprint = createBlueprint(String(input.name), input.kind as BlueprintKind | undefined);
    return {
      summary: `Blueprint "${blueprint.kind}" para "${blueprint.name}": ${blueprint.tree.length - 1} áreas sugeridas e ${blueprint.firstSteps.length} primeiros passos.`,
      data: blueprint,
      limitations: blueprint.limits,
    };
  },
});

registerTool({
  id: "project.create",
  name: "Criar projeto",
  category: "projects",
  description: "Cria um projeto no workspace do usuário. Em Fios de Intenção exige aprovação humana.",
  inputSchema: [
    { name: "name", type: "string", description: "Nome do projeto.", required: true, minLength: 2, maxLength: 80 },
    { name: "description", type: "string", description: "Descrição do projeto.", maxLength: 2000, default: "" },
  ],
  risk: "moderate",
  requiresApprovalInThread: true,
  allowedAgents: ["construtor", "executor"],
  async execute(input, ctx) {
    const project = await createProject(
      ctx.userId,
      { name: input.name, description: input.description },
      { source: ctx.source ?? "tool", ip: ctx.ip ?? null },
    );
    return {
      summary: `Projeto "${project.name}" criado com sucesso no workspace.`,
      data: { projectId: project.id, name: project.name, status: project.status, createdAt: project.createdAt },
    };
  },
});

registerTool({
  id: "project.archive",
  name: "Arquivar projeto",
  category: "projects",
  description: "Arquiva um projeto existente do usuário. Em Fios de Intenção exige aprovação humana.",
  inputSchema: [{ name: "projectId", type: "string", description: "ID do projeto.", required: true, minLength: 8, maxLength: 80 }],
  risk: "moderate",
  requiresApprovalInThread: true,
  allowedAgents: ["construtor", "executor"],
  async execute(input, ctx) {
    const project = await setProjectArchived(ctx.userId, String(input.projectId), true, { ip: ctx.ip ?? null, source: ctx.source ?? "tool" });
    return {
      summary: `Projeto "${project.name}" arquivado.`,
      data: { projectId: project.id, status: project.status, archivedAt: project.archivedAt },
    };
  },
});

registerTool({
  id: "project.list",
  name: "Listar projetos",
  category: "projects",
  description: "Lista os projetos do usuário por situação (ativos, arquivados ou todos).",
  inputSchema: [{ name: "status", type: "enum", description: "Filtro de situação.", enumValues: ["active", "archived", "all"], default: "all" }],
  risk: "low",
  allowedAgents: ["construtor", "pesquisador", "executor"],
  async execute(input, ctx) {
    const status = input.status as "active" | "archived" | "all";
    const projects = await listProjects(ctx.userId, status ?? "all");
    return {
      summary: projects.length
        ? `${projects.length} projeto(s): ${projects.slice(0, 8).map((p) => `${p.name} [${p.status}]`).join("; ")}${projects.length > 8 ? "; …" : ""}`
        : "Nenhum projeto encontrado.",
      data: { count: projects.length, projects: projects.map((p) => ({ id: p.id, name: p.name, description: p.description, status: p.status, updatedAt: p.updatedAt })) },
    };
  },
});

// Mantém a inferência de tipo acessível a outros módulos sem duplicação.
export { inferKind };
export function assertBlueprintKind(value: unknown): BlueprintKind {
  if (typeof value !== "string" || !["web", "api", "cli", "mobile", "generic"].includes(value)) throw badRequest("Tipo de projeto inválido.");
  return value as BlueprintKind;
}
