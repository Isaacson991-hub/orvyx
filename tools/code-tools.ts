import { analyzeCode } from "@/core/code-analysis";
import { badRequest } from "@/lib/validation";
import { registerTool } from "./registry";

registerTool({
  id: "code.static_analysis",
  name: "Análise estática de código",
  category: "code",
  description: "Procura segredos embutidos, eval/exec, XSS, SQL concatenado, catch vazio, delimitadores desbalanceados e outros sinais.",
  inputSchema: [
    { name: "code", type: "string", description: "Código-fonte a analisar.", required: true, minLength: 1, maxLength: 200_000 },
    { name: "language", type: "string", description: "Linguagem (opcional; inferida se omitida).", maxLength: 40 },
  ],
  risk: "low",
  allowedAgents: ["critico", "construtor", "executor"],
  async execute(input) {
    try {
      const analysis = analyzeCode(String(input.code), input.language ? String(input.language) : undefined);
      const high = analysis.findings.filter((f) => f.severity === "high").length;
      const medium = analysis.findings.filter((f) => f.severity === "medium").length;
      const total = analysis.findings.length;
      return {
        summary: `Revisão de ${analysis.lines} linha(s) em ${analysis.language}: veredito "${analysis.verdict}" com ${total} achado(s) (${high} alto(s), ${medium} médio(s)).`,
        data: analysis,
        limitations: analysis.limits,
      };
    } catch (error) {
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  },
});
