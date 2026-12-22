import type { AgentId } from "@/agents/definitions";
import { inferKind, slugifyName } from "./blueprint";

export interface PlannedStep {
  title: string;
  description: string;
  agentId: AgentId;
  toolId: string | null;
  toolInput: Record<string, unknown>;
  dependsOn: number[];
}

export interface Plan {
  title: string;
  description: string;
  kind: "data" | "code" | "document" | "research" | "project" | "generic";
  steps: PlannedStep[];
}

export interface PlanInput {
  objective: string;
  csv?: string;
  code?: string;
  text?: string;
}

export function deriveProjectName(objective: string): string {
  const cleaned = objective.replace(/\s+/g, " ").trim();
  const patterns = [
    /(?:criar|começar|iniciar|novo|nova|desenvolver|montar|registrar)\s+(?:um\s+|uma\s+|o\s+|a\s+)?(?:projeto\s+)?(?:de\s+|chamado\s+|chamada\s+|para\s+)?(.{2,60})/i,
    /projeto\s+(?:de\s+|chamado\s+|chamada\s+)?(.{2,60})/i,
  ];
  for (const pattern of patterns) {
    const match = cleaned.match(pattern);
    if (match?.[1]) {
      let name = match[1].split(/\s+(?:com|que|para|usando|onde|incluindo)\s+/i)[0];
      name = name.replace(/[.!?;:,]+$/g, "").trim();
      if (name.length >= 2) return name.charAt(0).toUpperCase() + name.slice(1);
    }
  }
  return cleaned.split(/\s+/).slice(0, 7).join(" ").replace(/[.!?;:,]+$/g, "").slice(0, 70) || "Novo projeto";
}

function titleFor(objective: string, fallback: string): string {
  const single = objective.replace(/\s+/g, " ").trim();
  if (!single) return fallback;
  return single.length > 78 ? `${single.slice(0, 75)}...` : single;
}

/**
 * Builds a plan using deterministic patterns. Each step names a real agent and,
 * when needed, a registered tool. Indices in dependsOn refer to steps in this
 * same plan; the thread service converts them to step IDs.
 */
export function buildPlan(input: PlanInput): Plan {
  const objective = input.objective.replace(/\s+/g, " ").trim();
  const title = titleFor(objective, "Fio de intenção");
  const lower = objective.toLowerCase();

  if (input.csv) {
    return {
      title,
      description: "Fluxo de análise de dados: ler CSV, revisar a leitura e registrar o resultado operacional.",
      kind: "data",
      steps: [
        {
          title: "Analisar o CSV",
          description: "Interpretar colunas, tipos, estatísticas descritivas e qualidade dos dados.",
          agentId: "analista",
          toolId: "data.csv",
          toolInput: { csv: input.csv },
          dependsOn: [],
        },
        {
          title: "Revisar a análise",
          description: "Verificar a consistência do relatório e apontar limitações ou lacunas.",
          agentId: "critico",
          toolId: null,
          toolInput: {},
          dependsOn: [0],
        },
        {
          title: "Registrar na memória operacional",
          description: "Guardar o resumo da execução para consulta posterior.",
          agentId: "curador",
          toolId: "memory.save",
          toolInput: { layer: "operational", kind: "thread_result", content: `Fio concluído: ${title}.`, importance: 3 },
          dependsOn: [1],
        },
      ],
    };
  }

  if (input.code) {
    return {
      title,
      description: "Fluxo de revisão de código: análise estática, recomendações técnicas e registro do resultado.",
      kind: "code",
      steps: [
        {
          title: "Executar análise estática",
          description: "Procurar segredos, execução dinâmica, XSS, SQL concatenado e outros sinais de risco.",
          agentId: "critico",
          toolId: "code.static_analysis",
          toolInput: { code: input.code },
          dependsOn: [],
        },
        {
          title: "Consolidar recomendações técnicas",
          description: "Transformar os achados em orientações práticas de correção e priorização.",
          agentId: "construtor",
          toolId: null,
          toolInput: {},
          dependsOn: [0],
        },
        {
          title: "Registrar na memória operacional",
          description: "Guardar o resumo da revisão para consulta posterior.",
          agentId: "curador",
          toolId: "memory.save",
          toolInput: { layer: "operational", kind: "thread_result", content: `Fio concluído: ${title}.`, importance: 3 },
          dependsOn: [1],
        },
      ],
    };
  }

  if (input.text) {
    return {
      title,
      description: "Fluxo de organização de documento: estrutura, revisão e registro.",
      kind: "document",
      steps: [
        {
          title: "Organizar o documento",
          description: "Extrair títulos, tópicos, frases-chave e extensão do texto.",
          agentId: "criador",
          toolId: "document.organize",
          toolInput: { text: input.text, title: title.slice(0, 100) },
          dependsOn: [],
        },
        {
          title: "Revisar a organização",
          description: "Avaliar clareza, completude e possíveis lacunas do material organizado.",
          agentId: "critico",
          toolId: null,
          toolInput: {},
          dependsOn: [0],
        },
        {
          title: "Registrar na memória operacional",
          description: "Guardar o resumo da organização para consulta posterior.",
          agentId: "curador",
          toolId: "memory.save",
          toolInput: { layer: "operational", kind: "thread_result", content: `Fio concluído: ${title}.`, importance: 3 },
          dependsOn: [1],
        },
      ],
    };
  }

  const projectIntent = /\b(criar|novo|nova|desenvolver|montar|iniciar|registrar|começar)\b/.test(lower) && /\b(projeto|app|aplicativo|site|sistema|api|plataforma)\b/.test(lower);
  if (projectIntent) {
    const projectName = deriveProjectName(objective);
    const kind = inferKind(`${projectName} ${objective}`);
    return {
      title,
      description: "Fluxo de projeto: escopo, criação do registro (com aprovação), blueprint técnico, revisão e registro.",
      kind: "project",
      steps: [
        {
          title: "Definir escopo e entregas",
          description: "Decompor o objetivo em entregas verificáveis e critérios de aceite.",
          agentId: "estrategista",
          toolId: null,
          toolInput: {},
          dependsOn: [],
        },
        {
          title: `Criar o projeto "${projectName}"`,
          description: "Operação sensível: cria um registro de projeto no workspace. Exige aprovação humana.",
          agentId: "construtor",
          toolId: "project.create",
          toolInput: { name: projectName, description: objective },
          dependsOn: [0],
        },
        {
          title: "Gerar blueprint técnico",
          description: "Propor estrutura de pastas, stack e primeiros passos para o tipo de projeto.",
          agentId: "construtor",
          toolId: "project.structure",
          toolInput: { name: projectName, kind },
          dependsOn: [0],
        },
        {
          title: "Revisar plano e blueprint",
          description: "Verificar se as etapas cobrem o objetivo e se há riscos ou lacunas.",
          agentId: "critico",
          toolId: null,
          toolInput: {},
          dependsOn: [1, 2],
        },
        {
          title: "Registrar na memória de longo prazo",
          description: "Guardar o registro do projeto e o resumo do plano.",
          agentId: "curador",
          toolId: "memory.save",
          toolInput: { layer: "long_term", kind: "project", content: `Projeto "${projectName}" (${slugifyName(projectName)}): ${objective}`, importance: 4 },
          dependsOn: [3],
        },
      ],
    };
  }

  if (/\b(pesquis|investig|levantar informa|buscar refer|referências|fontes)\b/.test(lower)) {
    return {
      title,
      description: "Fluxo de pesquisa interna: consultar memória e projetos autorizados, organizar achados e registrar.",
      kind: "research",
      steps: [
        {
          title: "Pesquisar no conhecimento do workspace",
          description: "Buscar memórias de longo prazo e projetos relacionados ao objetivo.",
          agentId: "pesquisador",
          toolId: "memory.search",
          toolInput: { query: objective, layer: "long_term", limit: 5 },
          dependsOn: [],
        },
        {
          title: "Organizar achados e lacunas",
          description: "Separar o que foi encontrado do que não foi verificado.",
          agentId: "pesquisador",
          toolId: null,
          toolInput: {},
          dependsOn: [0],
        },
        {
          title: "Registrar na memória operacional",
          description: "Guardar o resumo da pesquisa para consulta posterior.",
          agentId: "curador",
          toolId: "memory.save",
          toolInput: { layer: "operational", kind: "thread_result", content: `Fio concluído: ${title}.`, importance: 3 },
          dependsOn: [1],
        },
      ],
    };
  }

  return {
    title,
    description: "Fluxo geral: decompor o objetivo, desenvolver uma proposta, revisar e registrar.",
    kind: "generic",
    steps: [
      {
        title: "Decompor o objetivo",
        description: "Gerar etapas, dependências e critérios de conclusão.",
        agentId: "estrategista",
        toolId: "planning.decompose",
        toolInput: { objective },
        dependsOn: [],
      },
      {
        title: "Desenvolver proposta",
        description: "Produzir uma proposta estruturada a partir do plano (modelo determinístico).",
        agentId: "criador",
        toolId: null,
        toolInput: {},
        dependsOn: [0],
      },
      {
        title: "Revisar a proposta",
        description: "Apontar lacunas, riscos e próximos passos.",
        agentId: "critico",
        toolId: null,
        toolInput: {},
        dependsOn: [1],
      },
      {
        title: "Registrar na memória operacional",
        description: "Guardar o resumo do fio para consulta posterior.",
        agentId: "curador",
        toolId: "memory.save",
        toolInput: { layer: "operational", kind: "thread_result", content: `Fio concluído: ${title}.`, importance: 3 },
        dependsOn: [2],
      },
    ],
  };
}
