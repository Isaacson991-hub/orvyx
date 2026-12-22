export const AGENT_IDS = [
  "nucleo",
  "estrategista",
  "construtor",
  "critico",
  "criador",
  "pesquisador",
  "analista",
  "executor",
  "curador",
] as const;

export type AgentId = (typeof AGENT_IDS)[number];

export interface AgentDefinition {
  id: AgentId;
  name: string;
  role: string;
  description: string;
  responsibilities: string[];
  tools: string[];
  limitations: string[];
  accent: string;
}

/**
 * Nine functional agents. Each entry describes a real runtime with restricted
 * tools and deterministic behavior. They are not visual personas only.
 */
export const AGENTS: AgentDefinition[] = [
  {
    id: "nucleo",
    name: "NÚCLEO",
    role: "Coordenação geral",
    description: "Interpreta a solicitação, escolhe o fluxo, distribui etapas e consolida os resultados.",
    responsibilities: ["Interpretar solicitações", "Distribuir tarefas entre agentes", "Coordenar fluxos e dependências", "Consolidar a resposta final"],
    tools: [],
    limitations: ["Não executa ferramentas diretamente; delega aos agentes especializados.", "Segue regras determinísticas de intenção, sem raciocínio generativo."],
    accent: "#a78bfa",
  },
  {
    id: "estrategista",
    name: "ESTRATEGISTA",
    role: "Planejamento",
    description: "Transforma objetivos em etapas ordenadas, com dependências, responsáveis e critérios de conclusão.",
    responsibilities: ["Decompor objetivos", "Organizar etapas e prioridades", "Identificar dependências", "Planejar a execução"],
    tools: ["planning.decompose"],
    limitations: ["Planos usam modelos por palavra-chave; não avaliam incerteza nem custo real de mercado."],
    accent: "#8b5cf6",
  },
  {
    id: "construtor",
    name: "CONSTRUTOR",
    role: "Desenvolvimento técnico",
    description: "Estrutura projetos, registra iniciativas e propõe arquitetura e soluções técnicas.",
    responsibilities: ["Estruturar projetos", "Propor arquitetura e componentes", "Registrar projetos no workspace", "Sugerir soluções técnicas"],
    tools: ["project.structure", "project.create", "project.archive", "project.list", "code.static_analysis"],
    limitations: ["Gera blueprints e recomendações; não compila nem implanta código arbitrariamente.", "Criação e arquivamento de projetos dentro de fios exigem aprovação humana."],
    accent: "#38bdf8",
  },
  {
    id: "critico",
    name: "CRÍTICO",
    role: "Revisão e qualidade",
    description: "Revisa resultados, código e entregas com regras explícitas e aponta inconsistências.",
    responsibilities: ["Identificar erros", "Revisar resultados", "Avaliar qualidade e consistência", "Validar entregas antes da conclusão"],
    tools: ["code.static_analysis"],
    limitations: ["Revisão textual e estática por heurísticas; não substitui testes de execução."],
    accent: "#f59e0b",
  },
  {
    id: "criador",
    name: "CRIADOR",
    role: "Criação e conteúdo",
    description: "Estrutura textos, roteiros, briefs e conceitos usando modelos e transformação de conteúdo.",
    responsibilities: ["Criar estruturas de conteúdo", "Organizar documentos", "Elaborar briefs e roteiros", "Organizar ideias"],
    tools: ["document.organize"],
    limitations: ["Trabalha com modelos e com o texto fornecido; não gera prosa aberta como um modelo de linguagem."],
    accent: "#f472b6",
  },
  {
    id: "pesquisador",
    name: "PESQUISADOR",
    role: "Pesquisa e síntese",
    description: "Pesquisa no conhecimento autorizado do workspace: memória de longo prazo, projetos e documentos do usuário.",
    responsibilities: ["Pesquisar usando fontes autorizadas", "Organizar referências internas", "Comparar informações disponíveis", "Sinalizar o que não foi verificado"],
    tools: ["memory.search", "project.list"],
    limitations: ["Não navega na internet aberta nem acessa fontes externas não configuradas.", "Resultados sem correspondência são marcados como não verificados."],
    accent: "#34d399",
  },
  {
    id: "analista",
    name: "ANALISTA",
    role: "Análise de dados",
    description: "Processa CSV, JSON e números: estatísticas descritivas, qualidade dos dados, filtros, ordenação e agregações.",
    responsibilities: ["Analisar dados estruturados", "Calcular indicadores", "Identificar padrões descritivos", "Elaborar relatórios objetivos"],
    tools: ["data.csv", "data.json", "data.transform", "math.evaluate"],
    limitations: ["Faz análise descritiva; não prevê tendências nem treina modelos estatísticos."],
    accent: "#60a5fa",
  },
  {
    id: "executor",
    name: "EXECUTOR",
    role: "Execução autorizada",
    description: "Executa ferramentas permitidas, registra resultados e reporta falhas com precisão.",
    responsibilities: ["Executar operações permitidas", "Gerenciar ferramentas", "Registrar resultados e falhas", "Respeitar aprovações e limites"],
    tools: [
      "math.evaluate",
      "data.csv",
      "data.json",
      "data.transform",
      "code.static_analysis",
      "project.structure",
      "project.create",
      "project.archive",
      "project.list",
      "memory.save",
      "memory.search",
      "memory.list",
      "memory.update",
      "memory.delete",
      "planning.decompose",
      "document.organize",
      "integration.provider_status",
    ],
    limitations: ["Só executa ferramentas registradas. Não possui shell, acesso a arquivos do sistema ou rede arbitrária."],
    accent: "#fb7185",
  },
  {
    id: "curador",
    name: "CURADOR",
    role: "Memória e conhecimento",
    description: "Organiza, classifica, deduplica e recupera registros persistentes nas três camadas de memória.",
    responsibilities: ["Organizar memória", "Classificar informações", "Evitar duplicações", "Recuperar contexto relevante"],
    tools: ["memory.save", "memory.search", "memory.list", "memory.update", "memory.delete"],
    limitations: ["A relevância é calculada por sobreposição de termos e importância; não usa embeddings."],
    accent: "#c084fc",
  },
];

export const AGENT_MAP: Record<AgentId, AgentDefinition> = Object.fromEntries(AGENTS.map((agent) => [agent.id, agent])) as Record<
  AgentId,
  AgentDefinition
>;

export function isAgentId(value: string): value is AgentId {
  return (AGENT_IDS as readonly string[]).includes(value);
}

export function getAgentDefinition(agentId: string): AgentDefinition | null {
  return isAgentId(agentId) ? AGENT_MAP[agentId] : null;
}
