import { buildPlan } from "@/core/planner";
import { registerTool } from "./registry";

registerTool({
  id: "planning.decompose",
  name: "Decompor objetivo",
  category: "planning",
  description: "Transforma um objetivo em etapas ordenadas com agente responsável, ferramenta e dependências.",
  inputSchema: [{ name: "objective", type: "string", description: "Objetivo a decompor.", required: true, minLength: 3, maxLength: 500 }],
  risk: "low",
  allowedAgents: ["estrategista", "executor"],
  async execute(input) {
    const plan = buildPlan({ objective: String(input.objective) });
    return {
      summary: `Plano "${plan.title}" com ${plan.steps.length} etapa(s), tipo ${plan.kind}.`,
      data: plan,
      limitations: ["Decomposição por padrões determinísticos; revise as etapas antes de executar operações sensíveis."],
    };
  },
});
