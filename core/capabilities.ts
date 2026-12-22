export interface CapabilityItem {
  title: string;
  description: string;
  example: string;
}

/** Single source of truth for what the local engine really does. */
export const CAPABILITIES: CapabilityItem[] = [
  { title: "Matemática segura", description: "Expressões com operadores, parênteses e funções, sem eval.", example: "calcule (12 + 8) * 3 / 4" },
  { title: "Análise de CSV", description: "Tipos, estatísticas, qualidade, duplicatas e valores frequentes.", example: "cole um bloco ```csv e peça a análise" },
  { title: "Análise de JSON", description: "Validação e descrição da estrutura.", example: "analise este JSON: {\"itens\":[1,2]}" },
  { title: "Análise estática de código", description: "Segredos embutidos, eval, XSS, SQL concatenado, catch vazio e mais.", example: "analise este código + bloco de código" },
  { title: "Organização de documentos", description: "Títulos, tópicos, frases-chave, extensão e tempo de leitura.", example: "organize este documento + texto" },
  { title: "Memória persistente", description: "Salvar, buscar e recuperar contexto em três camadas.", example: "lembre que prefiro relatórios curtos" },
  { title: "Projetos", description: "Criar, listar, arquivar e guardar arquivos de texto por projeto.", example: "criar projeto Controle Financeiro" },
  { title: "Fios de Intenção", description: "Planejar, executar com dependências, aprovar e retomar.", example: "crie um plano para criar um projeto de agenda" },
  { title: "Provedores opcionais", description: "Gemini, Groq e OpenRouter para conversa aberta, com fallback local.", example: "status dos provedores" },
];

export const LIST = CAPABILITIES;
