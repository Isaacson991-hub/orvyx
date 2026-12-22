import { organizeDocument } from "@/core/document";
import { badRequest } from "@/lib/validation";
import { registerTool } from "./registry";

registerTool({
  id: "document.organize",
  name: "Organizar documento",
  category: "files",
  description: "Extrai títulos, tópicos, frases-chave, contagem de palavras e tempo de leitura de um texto. Não gera resumo autoral.",
  inputSchema: [
    { name: "text", type: "string", description: "Texto completo do documento.", required: true, minLength: 20, maxLength: 120_000 },
    { name: "title", type: "string", description: "Título opcional.", maxLength: 120 },
  ],
  risk: "low",
  allowedAgents: ["criador", "executor"],
  async execute(input) {
    try {
      const document = organizeDocument(String(input.text), typeof input.title === "string" && input.title ? input.title : undefined);
      return {
        summary: `Documento "${document.title}": ${document.wordCount} palavra(s), ${document.paragraphs} parágrafo(s), leitura estimada de ${document.readingMinutes} min, ${document.headings.length} título(s) explícito(s).`,
        data: document,
        limitations: [document.note],
      };
    } catch (error) {
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  },
});
