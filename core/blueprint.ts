/** Project blueprint generator: returns a concrete directory plan, writes nothing to disk. */

export type BlueprintKind = "web" | "api" | "cli" | "mobile" | "generic";

export interface ProjectBlueprint {
  name: string;
  slug: string;
  kind: BlueprintKind;
  summary: string;
  tree: string[];
  stack: string[];
  firstSteps: string[];
  limits: string[];
}

export function slugifyName(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "orvyx-project"
  );
}

export function inferKind(text: string): BlueprintKind {
  const t = text.toLowerCase();
  if (/\b(api|backend|servidor|serviço|microsserviço)\b/.test(t)) return "api";
  if (/\b(app|aplicativo|mobile|android|ios|pwa)\b/.test(t)) return "mobile";
  if (/\b(cli|linha de comando|terminal|script)\b/.test(t)) return "cli";
  if (/\b(site|web|frontend|landing|portfólio|dashboard|plataforma)\b/.test(t)) return "web";
  return "generic";
}

const TREES: Record<BlueprintKind, string[]> = {
  web: [
    "app/                 rotas e páginas (App Router)",
    "app/api/             rotas de servidor",
    "components/          componentes de interface",
    "core/                regras de negócio",
    "lib/                 utilitários e integrações",
    "database/            esquema, migrações e adaptadores",
    "public/              ícones, manifest e imagens",
    "tests/               testes unitários e de integração",
    "docs/                arquitetura, API e operação",
    ".env.example         variáveis necessárias (sem segredos)",
  ],
  api: [
    "app/api/             rotas REST",
    "core/                serviços e casos de uso",
    "database/            migrações e repositórios",
    "lib/                 autenticação, validação e erros",
    "tests/               testes de contrato e integração",
    "docs/                OpenAPI, arquitetura e deploy",
    ".env.example         variáveis necessárias (sem segredos)",
  ],
  cli: [
    "bin/                 ponto de entrada executável",
    "commands/            comandos e argumentos",
    "core/                lógica reutilizável",
    "lib/                 configuração e saída",
    "tests/               testes de comandos e unidade",
    "docs/                uso, exemplos e limitações",
  ],
  mobile: [
    "app/                 rotas e telas",
    "components/          componentes reutilizáveis",
    "core/                estado e regras de negócio",
    "public/              manifest, ícones e service worker",
    "tests/               testes de unidade e interface",
    "docs/                design, acessibilidade e publicação",
  ],
  generic: [
    "core/                lógica principal",
    "lib/                 utilitários",
    "config/              configuração por ambiente",
    "tests/               testes automatizados",
    "docs/                decisões e operação",
    ".env.example         variáveis necessárias (sem segredos)",
  ],
};

const STACKS: Record<BlueprintKind, { summary: string; stack: string[]; firstSteps: string[] }> = {
  web: {
    summary: "Aplicação web com renderização no servidor, API própria e persistência.",
    stack: ["Next.js (App Router) + TypeScript", "Tailwind CSS", "API REST em route handlers", "SQLite local / D1 ou PostgreSQL em produção", "Testes com Vitest"],
    firstSteps: ["Definir entidades e migrações iniciais", "Implementar autenticação e isolamento por usuário", "Criar a primeira rota vertical (UI → API → banco)", "Configurar build, health check e publicação"],
  },
  api: {
    summary: "Serviço HTTP com contratos explícitos, validação e persistência.",
    stack: ["Next.js route handlers ou Fastify + TypeScript", "Validação de entrada na borda", "SQLite local / PostgreSQL ou D1 em produção", "Testes de contrato com Vitest"],
    firstSteps: ["Modelar recursos e códigos de erro", "Definir esquema e migrações", "Implementar autenticação por token/sessão", "Documentar endpoints e publicar health check"],
  },
  cli: {
    summary: "Ferramenta de linha de comando com comandos pequenos e testáveis.",
    stack: ["Node.js + TypeScript", "Parser de argumentos sem dependências pesadas", "Vitest"],
    firstSteps: ["Definir comandos e códigos de saída", "Separar lógica (core) da interface (bin)", "Adicionar testes de comando", "Documentar instalação e uso"],
  },
  mobile: {
    summary: "Aplicação mobile-first instalável como PWA, com navegação por toque.",
    stack: ["Next.js + React + TypeScript", "Tailwind CSS com Breakpoints", "PWA: manifest, ícones e service worker", "API REST própria"],
    firstSteps: ["Projetar navegação inferior e alvos de toque ≥ 44px", "Implementar fluxo vertical no celular", "Adicionar manifest e funcionamento offline básico", "Testar em viewport 360px e 390px"],
  },
  generic: {
    summary: "Estrutura modular inicial para evoluir um produto ou serviço.",
    stack: ["TypeScript", "Módulos por responsabilidade", "Testes automatizados", "Documentação versionada"],
    firstSteps: ["Escrever o objetivo em uma frase", "Listar entregas verificáveis", "Criar a estrutura mínima", "Automatizar testes e build"],
  },
};

export function createBlueprint(name: string, kind?: BlueprintKind, hint?: string): ProjectBlueprint {
  const cleanName = name.trim().slice(0, 80) || "Novo projeto";
  const resolvedKind = kind ?? inferKind(`${cleanName} ${hint ?? ""}`);
  const preset = STACKS[resolvedKind];
  return {
    name: cleanName,
    slug: slugifyName(cleanName),
    kind: resolvedKind,
    summary: preset.summary,
    tree: [`${slugifyName(cleanName)}/`, ...TREES[resolvedKind].map((entry) => `├─ ${entry}`)],
    stack: preset.stack,
    firstSteps: preset.firstSteps,
    limits: ["Blueprint textual: não cria arquivos no disco. Use-o como ponto de partida para o repositório do projeto."],
  };
}
