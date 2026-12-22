# Agentes e ferramentas

Nove agentes funcionais, definidos em `agents/definitions.ts` e executados por `agents/runtime.ts`. Não são personas visuais: cada agente tem identificação, responsabilidades, ferramentas permitidas, limitações declaradas e histórico de execuções (`agent_executions`).

## Os nove agentes

| ID | Nome | Papel | Ferramentas permitidas |
|---|---|---|---|
| `nucleo` | NÚCLEO | Coordenação geral; interpreta, escolhe o fluxo, distribui e consolida | Nenhuma (delega) |
| `estrategista` | ESTRATEGISTA | Planejamento; objetivo em etapas com dependências | `planning.decompose` |
| `construtor` | CONSTRUTOR | Desenvolvimento técnico; estrutura projetos, blueprints e análise estática | `project.structure`, `project.create`, `project.archive`, `project.list`, `code.static_analysis` |
| `critico` | CRÍTICO | Revisão e qualidade; achados e inconsistências | `code.static_analysis` |
| `criador` | CRIADOR | Criação e conteúdo; estrutura textos, roteiros e briefs | `document.organize` |
| `pesquisador` | PESQUISADOR | Pesquisa interna na memória e projetos autorizados | `memory.search`, `project.list` |
| `analista` | ANALISTA | Dados e cálculos; CSV, JSON, transformações, matemática | `data.csv`, `data.json`, `data.transform`, `math.evaluate` |
| `executor` | EXECUTOR | Execução autorizada de ferramentas registradas | Todas as 17 |
| `curador` | CURADOR | Memória e conhecimento; salvar, buscar, listar, atualizar, excluir | `memory.save`, `memory.search`, `memory.list`, `memory.update`, `memory.delete` |

## As 17 ferramentas

| ID | Categoria | Risco | Aprovação em fio |
|---|---|---|---|
| `math.evaluate` | math | baixo | não |
| `data.csv` | data | baixo | não |
| `data.json` | data | baixo | não |
| `data.transform` | data | baixo | não |
| `code.static_analysis` | code | baixo | não |
| `project.structure` | projects | baixo | não |
| `project.create` | projects | moderado | **sim** |
| `project.archive` | projects | moderado | **sim** |
| `project.list` | projects | baixo | não |
| `memory.save` | memory | baixo | não |
| `memory.search` | memory | baixo | não |
| `memory.list` | memory | baixo | não |
| `memory.update` | memory | baixo | não |
| `memory.delete` | memory | alto | **sim** |
| `planning.decompose` | planning | baixo | não |
| `document.organize` | files | baixo | não |
| `integration.provider_status` | integrations | baixo | não |

Cada ferramenta tem `id`, `name`, `category`, `description`, `inputSchema` (campos tipados, obrigatórios, limites, enum), `risk`, `requiresApprovalInThread`, `allowedAgents` e `execute`.

## Regras de execução

1. `runAgent` valida o ID do agente; desconhecido → `400`.
2. Sem `toolInvocation` explícito, alguns agentes usam uma invocação padrão (ESTRATEGISTA decompõe, CONSTRUTOR estrutura, PESQUISADOR e CURADOR consultam memória). NÚCLEO, CRÍTICO, CRIADOR, ANALISTA e EXECUTOR não recebem ferramenta automática.
3. A ferramenta precisa constar em `agent.tools` **e** em `allowedAgents`; caso contrário a execução falha com registro (`não está autorizado`).
4. `executeTool` valida a entrada por schema, rejeita campos desconhecidos, verifica `requiresApprovalInThread` quando há `threadId` e `approved !== true`, executa e registra em `tool_executions` (sucesso ou erro, com duração).
5. `runAgent` persiste em `agent_executions`: tarefa, status, entrada resumida, saída (resumo, dados, ferramentas, limitações), erro, duração.
6. `ApprovalRequiredError` sobe do agente para o fio, que devolve a etapa para `pending` e o fio para `awaiting_approval`.
7. Toda execução retorna `summary` não vazio, `data`, `toolsUsed`, `limitations` e `durationMs`.

## Aprovação humana

- **Onde:** dentro de Fios de Intenção. Em chat/API direta, a mesma ferramenta pode ser chamada porque a ação é explícita do usuário naquele momento.
- **Como:** a etapa sensível fica `pending` com `approved_at` nulo; o fio para em `awaiting_approval`. A aprovação grava `approved_at` e o ID do aprovador é o dono do fio (sessão autenticada). Só então a etapa executa com `approved: true`.
- **Quem pode aprovar:** somente o dono do fio; outro usuário recebe `404`.
- **O que acontece se recusar:** cancele o fio. Etapas pendentes viram `cancelled`; resultados já comprovados permanecem.

## Limitações por agente

As limitações ficam visíveis no dashboard, na página de agentes e nas respostas. Exemplos: o CRÍTICO faz revisão por regras e não executa testes; o PESQUISADOR só consulta dados do próprio usuário e não acessa a internet; o ANALISTA só processa dados fornecidos; o EXECUTOR não tem shell nem rede arbitrária; o CURADOR não usa embeddings.
