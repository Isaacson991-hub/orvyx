import { evaluateExpression, formatNumber, MathEvaluationError } from "@/core/math";
import { badRequest } from "@/lib/validation";
import { registerTool } from "./registry";

registerTool({
  id: "math.evaluate",
  name: "Avaliador matemático",
  category: "math",
  description: "Calcula expressões aritméticas com + - * / % ^, parênteses e funções como sqrt, round, min, max, log e sin. Não usa eval.",
  inputSchema: [{ name: "expression", type: "string", description: "Expressão matemática, ex.: (12 + 8) * 3 / 4", required: true, minLength: 1, maxLength: 300 }],
  risk: "low",
  allowedAgents: ["analista", "executor"],
  async execute(input) {
    const expression = String(input.expression);
    try {
      const value = evaluateExpression(expression);
      const formatted = formatNumber(value);
      return {
        summary: `${expression} = ${formatted}`,
        data: { expression, value, formatted },
        limitations: ["Aritmética de ponto flutuante IEEE 754; arredondamentos decimais podem ocorrer."],
      };
    } catch (error) {
      if (error instanceof MathEvaluationError) throw badRequest(error.message);
      throw error;
    }
  },
});
