import { beforeAll, describe, expect, it } from "vitest";
import { evaluateExpression, formatNumber } from "@/core/math";
import { analyzeCsv, parseCsv, describeJson } from "@/core/csv";
import { analyzeCode, guessLanguage } from "@/core/code-analysis";
import { organizeDocument } from "@/core/document";
import { processWithEngine } from "@/core/engine";
import { deriveProjectName } from "@/core/planner";
import { makeUser, resetDb } from "./helpers";

describe("motor local determinístico", () => {
  describe("matemática segura", () => {
    it("avalia precedência, parênteses e funções", () => {
      expect(evaluateExpression("2 + 3 * 4")).toBe(14);
      expect(evaluateExpression("(2 + 3) * 4")).toBe(20);
      expect(evaluateExpression("sqrt(81) + 2^3")).toBe(17);
      expect(evaluateExpression("2 ** 10")).toBe(1024);
      expect(evaluateExpression("3 * 2 ** 3")).toBe(24);
      expect(formatNumber(10 / 4)).toBe("2.5");
    });

    it("rejeita execução de código e expressões inválidas", () => {
      expect(() => evaluateExpression("process.exit(1)")).toThrow();
      expect(() => evaluateExpression("__import__('os')")).toThrow();
      expect(() => evaluateExpression("2 +")).toThrow();
      expect(() => evaluateExpression("1 / 0")).toThrow();
    });
  });

  describe("CSV", () => {
    const sample = "nome,idade,salario\nAna,30,5000\nBruno,25,4200\nCarla,,5100\nAna,30,5000\n";
    it("detecta delimitador e analisa colunas numéricas, ausentes e duplicadas", () => {
      expect(parseCsv("a;b\n1;2\n3;4").delimiter).toBe(";");
      const { analysis } = analyzeCsv(sample);
      expect(analysis.rowCount).toBe(4);
      expect(analysis.columnCount).toBe(3);
      const idade = analysis.columns.find((c) => c.name === "idade")!;
      expect(idade.type).toBe("number");
      expect(idade.missing).toBe(1);
      expect(idade.stats?.mean).toBeCloseTo(28.3333, 3);
      expect(analysis.quality.duplicateRows).toBe(1);
      expect(analysis.quality.missingCells).toBe(1);
    });

    it("descreve JSON com tipos e presença de campos", () => {
      const out = describeJson([{ id: 1, nome: "A" }, { id: 2, email: "x@y.com" }]) as { rootType: string; nodeCount: number; fields: { field: string; presence: number }[]; length?: number };
      expect(out.rootType).toBe("array");
      expect(out.nodeCount).toBeGreaterThan(3);
      expect(out.fields.find((f) => f.field === "id")?.presence).toBe(100);
    });
  });

  describe("código e documento", () => {
    it("encontra sinais de risco na análise estática sem executar o código", () => {
      const code = [
        "const apiKey = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';",
        "function run(userInput) {",
        "  eval(userInput);",
        "  document.getElementById('x').innerHTML = userInput;",
        "  db.query('SELECT * FROM users WHERE id = ' + userInput);",
        "}",
      ].join("\n");
      expect(guessLanguage(code)).toBe("javascript");
      const out = analyzeCode(code);
      expect(out.findings.length).toBeGreaterThanOrEqual(3);
      expect(out.findings.some((f) => f.severity === "high")).toBe(true);
      expect(out.limits.length).toBeGreaterThan(0);
    });

    it("organiza documento em títulos, tópicos e extensão", () => {
      const doc = organizeDocument("# Relatório trimestral\n\nAs vendas cresceram 12% no trimestre. O custo caiu.\n\n## Próximos passos\n\nRevisar metas. Ampliar equipe.", "Relatório");
      expect(doc.title).toBe("Relatório");
      expect(doc.wordCount).toBeGreaterThan(10);
      expect(doc.headings.length).toBeGreaterThanOrEqual(2);
      expect(doc.outline.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("classificador e orquestração sem API", () => {
    let user: { id: string };
    beforeAll(async () => {
      await resetDb();
      user = await makeUser("engine");
    });

    it("resolve matemática pelo agente ANALISTA e ferramenta registrada", async () => {
      const out = await processWithEngine({ userId: user.id, message: "calcule 12 * (3 + 4)" });
      expect(out.provider).toBe("local");
      expect(out.model).toBe("orvyx-local-v1");
      expect(out.intent).toBe("math");
      expect(out.reply).toContain("84");
      expect(out.structured).toMatchObject({ kind: "math" });
      expect(out.toolsUsed).toContain("math.evaluate");
      expect(out.agents.some((a) => a.id === "analista")).toBe(true);
    });

    it("analisa CSV cercado por bloco de código", async () => {
      const out = await processWithEngine({ userId: user.id, message: "Analise este CSV:\n\n```csv\nproduto,preco\nA,10\nB,20\nC,30\n```" });
      expect(out.intent).toBe("csv");
      expect(out.structured?.kind).toBe("csv");
      expect((out.structured?.data as { rowCount: number }).rowCount).toBe(3);
      expect(out.toolsUsed).toContain("data.csv");
    });

    it("analisa JSON com bloco json", async () => {
      const out = await processWithEngine({ userId: user.id, message: "Descreva este JSON:\n```json\n{\"pedido\": 1, \"itens\": [{\"sku\": \"A\"}]}\n```" });
      expect(out.intent).toBe("json");
      expect(out.structured?.kind).toBe("json");
      expect(out.toolsUsed).toContain("data.json");
    });

    it("revisa código com bloco de linguagem e delega ao CRÍTICO com achados reais", async () => {
      const out = await processWithEngine({ userId: user.id, message: "Revise este código:\n```js\nfunction x(a){ return eval(a); }\n```" });
      expect(out.intent).toBe("code");
      expect(out.structured?.kind).toBe("code");
      expect(out.toolsUsed).toContain("code.static_analysis");
      expect(out.agents.some((a) => a.id === "critico")).toBe(true);
      const data = out.structured?.data as { findings?: { rule: string }[]; verdict?: string; language?: string };
      expect(data.findings?.length).toBeGreaterThanOrEqual(1);
      expect(data.findings?.some((f) => f.rule === "dynamic-execution")).toBe(true);
      expect(data.verdict).toBe("atenção");
      expect(data.language).toBe("javascript");
      expect(out.reply).toContain("eval");
      expect(out.reply).not.toContain("Nenhum sinal de risco");
    });

    it("organiza documento markdown com o CRIADOR", async () => {
      const out = await processWithEngine({ userId: user.id, message: "Organize este documento:\n```markdown\n# Plano\n\nPrimeiro parágrafo do plano. Segundo ponto importante.\n\n## Metas\n\nCrescer com qualidade.\n```" });
      expect(out.intent).toBe("document");
      expect(out.structured?.kind).toBe("document");
      expect(out.toolsUsed).toContain("document.organize");
    });

    it("salva e recupera memória de longo prazo pelo chat", async () => {
      const saved = await processWithEngine({ userId: user.id, message: "lembre que prefiro relatórios com números antes do texto" });
      expect(saved.intent).toBe("memory_save");
      expect(saved.structured?.kind).toBe("memory_saved");
      expect(saved.toolsUsed).toContain("memory.save");

      const found = await processWithEngine({ userId: user.id, message: "o que você lembra sobre relatórios?" });
      expect(found.intent).toBe("memory_search");
      expect(found.reply).toContain("números antes do texto");
      expect(found.structured?.kind).toBe("memory_search");
    });

    it("responde ajuda com capacidades reais e declara limitações", async () => {
      const out = await processWithEngine({ userId: user.id, message: "ajuda" });
      expect(out.intent).toBe("help");
      expect(out.reply).toContain("determinístico");
      expect(out.reply).toContain("não faz sozinho");
      expect(out.structured?.kind).toBe("capabilities");
    });

    it("não simula LLM em conversa aberta: fallback local honesto", async () => {
      const out = await processWithEngine({ userId: user.id, message: "escreva um poema criativo sobre gatos astronautas" });
      expect(out.provider).toBe("local");
      expect(out.intent).toBe("limitation");
      expect(out.agents.some((a) => a.id === "nucleo")).toBe(true);
      expect(out.reply.length).toBeGreaterThan(30);
    });

    it("cria projeto via chat com rastreabilidade e lista projetos", async () => {
      const created = await processWithEngine({ userId: user.id, message: "criar projeto Controle Financeiro" });
      expect(created.intent).toBe("project_create");
      expect(created.structured?.kind).toBe("project");
      const list = await processWithEngine({ userId: user.id, message: "listar meus projetos" });
      expect(list.intent).toBe("project_list");
      expect(list.reply).toContain("Controle Financeiro");
      expect(deriveProjectName("criar um projeto de controle de estoque")).toContain("Controle de estoque");
    });
  });
});
