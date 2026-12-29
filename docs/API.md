# API REST

Base: mesma origem da aplicação. Todas as respostas de sucesso usam `Cache-Control: no-store`.

## Envelope

Sucesso:

```json
{ "ok": true, "data": { } }
```

Erro:

```json
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "Mensagem em português.", "details": null } }
```

Códigos HTTP e códigos de erro: `400 BAD_REQUEST`/`VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `413 PAYLOAD_TOO_LARGE`, `429 RATE_LIMITED`, `503 ENCRYPTION_UNAVAILABLE`, `500 INTERNAL_ERROR`.

## Autenticação e CSRF

- Sessão por cookie `orvyx_session` (`HttpOnly`, `SameSite=Lax`, `Secure` em HTTPS). Envie o cookie em todas as rotas privadas.
- Mutações (`POST`, `PUT`, `PATCH`, `DELETE`) com cabeçalho `Origin` exigem que ele seja igual à origem da aplicação (ou `ORVYX_APP_ORIGIN`). Clientes sem `Origin` ainda precisam de sessão válida.
- Rotas privadas sem sessão retornam `401`.

## Autenticação

| Método e rota | Corpo | Resposta |
|---|---|---|
| `POST /api/auth/register` | `{ name, email, password }` | `201 { user, recoveryCode }` e cookie de sessão. Rate limit por IP. |
| `POST /api/auth/login` | `{ email, password }` | `{ user }` e cookie. |
| `POST /api/auth/logout` | — | `{ loggedOut: true }`; revoga a sessão e limpa o cookie. |
| `POST /api/auth/forgot` | `{ email }` | Mensagem neutra (não revela se o e-mail existe). |
| `POST /api/auth/password` | `{ currentPassword, newPassword }` | Autenticado. Troca a senha, revoga sessões antigas e renova a atual. |
| `POST /api/auth/recovery` | `{ password }` | Autenticado. Gera novo código de recuperação (invalida o anterior). |
| `POST /api/auth/recover` | `{ email, code, newPassword }` | Redefine a senha e retorna um novo `recoveryCode`. |

## Conta e configurações

| Método e rota | Descrição |
|---|---|
| `GET /api/settings` | `{ user, settings }` do usuário atual. |
| `PUT /api/settings` | Atualiza `name`, `bio`, `theme` (`obsidian`/`ivory`), `accent` (`violet`/`ice`/`aurora`), `reducedMotion`, `defaultProvider` (`auto`/`local`/`gemini`/`groq`/`openrouter`), `routingStrategy` (`adaptive`/`local_first`/`single`), `memoryEnabled`. |
| `GET /api/account/export` | Download JSON com os dados do usuário, sem hashes de senha, código de recuperação ou chaves de provedores. |
| `DELETE /api/account` | `{ password }`. Exclui a conta e os dados associados. |
| `GET /api/health` | Público. Estado da aplicação, banco (`Supabase PostgreSQL`/`Cloudflare D1`/`SQLite local`), motor local e versão do schema (6 no Supabase; 4 em D1/SQLite). Em falha de banco retorna 503 `UNHEALTHY` sem detalhes internos. |
| `POST /api/admin/d1-export` | **Temporária, administrativa e não pública.** Exporta os dados do D1 em JSON verificável no runtime autorizado. Responde 404 se `ORVYX_D1_EXPORT_TOKEN` não estiver configurado; exige `Authorization: Bearer <token>` (401 se inválido). Remover após a migração autorizada. |
| `GET /api/dashboard` | Estatísticas reais e atividade recente do workspace. |

## Chat e conversas

| Método e rota | Descrição |
|---|---|
| `GET /api/conversations` | Lista conversas do usuário. |
| `POST /api/conversations` | `{ title? }` cria uma conversa. |
| `GET /api/conversations/[id]` | `{ conversation, messages }`. |
| `PATCH /api/conversations/[id]` | `{ title }` renomeia. |
| `DELETE /api/conversations/[id]` | Exclui a conversa e mensagens. |
| `POST /api/chat` | `{ conversationId?, message, provider? }`. Cria a conversa se necessário; retorna `{ conversation, userMessage, assistantMessage, result }`. `result` inclui `provider`, `model`, `intent`, `reply`, `structured`, `agents`, `toolsUsed`, `threadId`, `limitations`, `notice`, `fallbackFrom`, `totalTokens` e `routing`. |

`provider` aceita `auto` (padrão, roteamento adaptativo), `local_first`, `local`, `gemini`, `groq`, `openrouter`. Todos os provedores podem receber qualquer categoria; a seleção manual encaminha a solicitação ao provedor escolhido. No modo automático, tarefas determinísticas são priorizadas pelo motor local. Em falha ou resultado inadequado, outro provedor elegível assume e o motor local é a última rede de segurança (máximo de 3 tentativas, com até 2 provedores externos e o motor local por último).

`routing` contém `strategy` (`adaptive`/`local_first`/`single`), `requested`, `selectedProvider`, `selectedName`, `engine`, `reason`, `status` (`completed`/`completed_with_fallback`/`completed_with_limitations`/`failed`), `durationMs`, `attempts` (provedor, modelo, estado, duração, qualidade, erro/motivo, custo, tokens), `attemptsCount`, `estimatedCostUsd`, `category`, `categoryLabel`, `complexity`, `taskIntent`, `requiredCapabilities`, `requestedFormat`, `evaluation` (`ok`, `score`, `issues`), `candidates` (pontuação e motivo), `context` (`historyTurns`, `memoryItems`, `estimatedTokens`, `redactions`, `truncatedHistory`) e `decisionId`.

## Memória

| Método e rota | Descrição |
|---|---|
| `GET /api/memory?layer=all\|short_term\|long_term\|operational` | `{ memories, stats }`. |
| `POST /api/memory` | `{ content, layer?, kind?, importance?, expiresAt? }`. Conteúdo idêntico na mesma camada é deduplicado. |
| `PATCH /api/memory/[id]` | `{ content?, importance?, kind?, layer? }`. |
| `DELETE /api/memory/[id]` | Exclui um registro. |
| `DELETE /api/memory?layer=...` | Sem `layer` ou `layer=all` limpa todas as camadas; caso contrário, limpa a camada indicada. |

Limites por camada: curto prazo 60 (expiração automática), longo prazo 500, operacional 300.

## Projetos

| Método e rota | Descrição |
|---|---|
| `GET /api/projects?status=all\|active\|archived` | Lista projetos. |
| `POST /api/projects` | `{ name, description? }` cria projeto. Limite de 100 ativos. |
| `GET /api/projects/[id]` | Projeto, arquivos, atividades e fios vinculados. |
| `PATCH /api/projects/[id]` | Atualiza nome/descrição e aceita `archived` para arquivar/desarquivar. |
| `DELETE /api/projects/[id]` | Exclui o projeto e seus arquivos. |
| `POST /api/projects/[id]/files` | `{ name, content, kind? }` adiciona arquivo (até 300.000 caracteres, 60 arquivos por projeto). |
| `GET /api/projects/[id]/files/[fileId]` | Conteúdo do arquivo. |
| `DELETE /api/projects/[id]/files/[fileId]` | Exclui o arquivo. |

Tipos de arquivo: `csv`, `json`, `markdown`, `code`, `text`.

## Fios de Intenção

| Método e rota | Descrição |
|---|---|
| `GET /api/threads?status=...` | Lista fios; recupera fios estagnados antes de listar. |
| `POST /api/threads` | `{ objective, title?, projectId?, csv?, code?, text? }`. Cria o plano e executa; retorna `201 { thread }`. Pode parar em `awaiting_approval`. |
| `GET /api/threads/[id]` | Fio com etapas, dependências, resultados e aprovação. |
| `POST /api/threads/[id]/approve` | `{ stepId? }` aprova a próxima etapa sensível pendente (ou a indicada) e retoma a execução. |
| `POST /api/threads/[id]/resume` | Retoma fio `pending`/`failed`; idempotente em `completed`; `409` em `cancelled`. |
| `POST /api/threads/[id]/cancel` | Cancela etapas pendentes/executando e marca o fio como `cancelled`. |

Formatos de plano reconhecidos: CSV (3 etapas), código (3), documento (3), pesquisa interna (3), projeto (5, com `project.create` sujeito a aprovação) e objetivo genérico (4).

## Agentes e ferramentas

| Método e rota | Descrição |
|---|---|
| `GET /api/agents` | Lista os nove agentes, responsabilidades, ferramentas e limitações. |
| `POST /api/agents/[id]/run` | `{ task, toolId?, toolInput? }`. Executa o agente, registra em `agent_executions` e retorna `{ execution }`. Ferramenta fora da lista do agente resulta em falha registrada. |
| `GET /api/tools` | Lista as 17 ferramentas com categoria, risco, schema e agentes autorizados. |
| `POST /api/tools/[id]/run` | `{ input }`. Valida schema e permissões e executa a ferramenta; em fios, ferramentas sensíveis exigem aprovação prévia. |

## Provedores

| Método e rota | Descrição |
|---|---|
| `GET /api/providers` | `{ defaultProvider, providers }` sem nenhuma chave. Status: `ready` (local), `configured`, `error` (erro de configuração, indisponível para seleção automática), `disabled`, `not_configured`. |
| `PUT /api/providers/[id]` | `{ apiKey?, model?, enabled?, clearKey?, isDefault? }`. `id` ∈ `gemini`, `groq`, `openrouter`; `local` não é configurável. Chave tem 8–500 caracteres. `baseUrl` é fixa. |
| `POST /api/providers/[id]/test` | Testa a conexão usando a chave salva e registra `last_status`/`last_error`/`last_error_kind` sanitizados. Usa orçamento mínimo de 256 tokens para cobrir raciocínio interno de modelos como `openai/gpt-oss-120b`. |

Regras: ativar exige chave; `isDefault: true` exige provedor ativo com chave e é validado antes de qualquer gravação; desativar um provedor que era padrão restaura `auto`; remover a chave (`clearKey: true`) exige provedor desativado.

## Roteamento

| Método e rota | Descrição |
|---|---|
| `GET /api/routing` | Autenticado. Retorna `{ providers, recentDecisions, totals }`. `providers` traz, por provedor, tentativas, sucessos, falhas, taxa de sucesso, qualidade média, latência média, taxa de erro, custo observado, falhas consecutivas, estado de espera curta e `neutral` (sem histórico). `recentDecisions` lista as últimas decisões com estratégia, categoria, provedor selecionado, tentativas, estado, duração e custo estimado. |
