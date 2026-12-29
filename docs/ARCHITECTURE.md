# Arquitetura

## Visão geral

```
Navegador (PWA, React 19)
   │  fetch same-origin, cookie orvyx_session
   ▼
Next.js App Router (route handlers em app/api/**)
   │  requireUser + assertSameOrigin + validação
   ▼
Serviços de domínio
   ├─ core/engine.ts ──► intelligence/intelligence-core.ts
   │     ├─ TaskClassifier → SmartRouter (ProviderRegistry, ProviderCapabilities, ProviderScoring)
   │     ├─ ContextManager → ExecutionManager
   │     │     ├─ core/local-engine.ts ──► agents/runtime.ts ──► tools/registry.ts ──► 17 ferramentas
   │     │     └─ providers/service.ts ──► provedores externos (opcionais)
   │     └─ ResponseEvaluator → FallbackManager → RoutingAnalytics
   ├─ core/chat.ts         (persistência de conversa e metadados de roteamento)
   ├─ threads/threads.ts
   ├─ memory/memory.ts
   ├─ projects/projects.ts
   └─ lib/* (auth, settings, rate-limit, audit, crypto)
   ▼
database/index.ts  ◄─────────────── contrato Db ──────────────────────┘
   ├─ Supabase PostgreSQL (pooler TLS)       → persistência principal (SUPABASE_DB_URL)
   ├─ SQLite local (node:sqlite)             → ./data/orvyx.db (somente dev/testes)
   └─ Cloudflare D1 (binding DB)             → somente ORVYX_DB=d1 explícito (transição) e exportação temporária
```

Não existe dependência de serviços externos para as funções principais. Os provedores externos são uma camada opcional para conversa aberta. O banco é selecionado por `database/index.ts`: `ORVYX_DB=supabase` (ou `SUPABASE_DB_URL` presente) usa Supabase; em produção sem Supabase a aplicação falha fechado (`SUPABASE_DB_URL_MISSING`), sem fallback para SQLite/D1; SQLite é usado apenas em desenvolvimento/testes (bloqueado em produção); D1 somente com `ORVYX_DB=d1` explícito durante a transição autorizada. A exportação temporária do D1 usa a rota administrativa `POST /api/admin/d1-export`, protegida por token e desabilitada por padrão.

## Estrutura de pastas

| Pasta | Responsabilidade |
|---|---|
| `app/(auth)` | Login, cadastro e recuperação de senha |
| `app/(app)` | Workspace autenticado: dashboard, chat, agentes, projetos, fios, memória, provedores, configurações |
| `app/api/**` | API REST com envelope `{ ok, data }` ou `{ ok, error }` |
| `components/` | Componentes client, UI base, shell, telas e formulários |
| `core/` | Motor determinístico (`local-engine.ts`), classificador, planejador, chat, dashboard, exportação |
| `intelligence/` | IntelligenceCore, SmartRouter, ProviderRegistry, ProviderCapabilities, TaskClassifier, ProviderScoring, ExecutionManager, ResponseEvaluator, FallbackManager, ContextManager, RoutingAnalytics |
| `agents/` | Nove definições de agentes e runtime que registra execuções |
| `tools/` | Registro de ferramentas, validação de entrada, execução com permissões e log |
| `memory/` | Camadas de memória, busca lexical, deduplicação e limites |
| `threads/` | Fios de Intenção: criação, execução, aprovação, retomada, cancelamento, recuperação |
| `projects/` | Projetos e arquivos |
| `providers/` | Metadados, status, teste de conexão e chamadas aos provedores externos |
| `database/` | Contrato `Db`, adaptadores PostgreSQL/Supabase, SQLite e D1 (transição/exportação), migrações versionadas e exportação/importação verificável |
| `supabase/migrations/` | SQL PostgreSQL versionado (1–6), gerado a partir de `database/postgres-migrations.ts` |
| `lib/` | Sessão, senha, criptografia AES-256-GCM, API, rate limit, auditoria, settings |
| `public/` | Ícones, manifest e service worker |
| `scripts/` | Migração, backup, criação de admin, ícones e teste de fumaça HTTP |
| `tests/` | Suíte Vitest |

## Modelo de dados

17 tabelas de dados + `_migrations`. No SQLite/D1 são quatro migrações (`database/migrations.ts`, schema 4); no PostgreSQL/Supabase são seis migrações (`database/postgres-migrations.ts` e `supabase/migrations/`, schema 6):

| Grupo | Tabelas |
|---|---|
| Identidade | `users`, `sessions`, `user_settings`, `rate_limits`, `audit_logs` |
| Conversa | `conversations`, `messages` |
| Inteligência | `memories`, `agent_executions`, `tool_executions` |
| Fios | `intention_threads`, `intention_steps` |
| Projetos | `projects`, `project_files` |
| Provedores | `providers` |
| Roteamento (migração 2) | `provider_metrics`, `routing_decisions` |
| Controle | `_migrations` |

Migração 1 (`initial_schema`): 15 tabelas de dados. Migração 2 (`universal_intelligence_routing`): adiciona `user_settings.routing_strategy` e as tabelas `provider_metrics` e `routing_decisions`, sem alterar dados existentes. Migração 3 (`gemini_default_model_update`): troca o modelo salvo `gemini-2.5-flash` pelo padrão atual `gemini-3.5-flash-lite`. Migração 4 (`provider_health_and_groq_model_update`): adiciona `providers.last_error_kind` e troca o modelo aposentado `llama-3.3-70b-versatile` do Groq por `openai/gpt-oss-120b`, limpando o último teste. As migrações 3 e 4 não alteram usuários, conversas, memórias nem chaves. Migração PostgreSQL 5 (`supabase_row_level_security`, somente Supabase): ativa RLS nas 17 tabelas, cria a política `orvyx_owner_all` com `auth.uid()` em 16 tabelas de usuário e deixa `rate_limits` e `_migrations` acessíveis apenas pelo papel de serviço; a política usa `auth.uid()::text` porque os IDs ORVYX são `TEXT` e o `auth.uid()` real do Supabase retorna `uuid`. Migração PostgreSQL 6 (`supabase_minimal_table_grants`): remove privilégios herdados extras de `authenticated` (mantém apenas `SELECT, INSERT, UPDATE, DELETE`) e zera privilégios de `anon`.

Todas as tabelas de dados têm `user_id` e as consultas filtram por ele. Chaves estrangeiras usam `ON DELETE CASCADE` para que a exclusão da conta remova os dados associados. `providers` tem restrição única `(user_id, provider)`.

As migrações são aplicadas de forma preguiçosa e idempotente por `ensureMigrated()`, registradas em `_migrations`. `resetDatabaseForTests()` fecha e esquece o adaptador.

### Adaptadores

- **SQLite (`database/sqlite.ts`):** usa `process.getBuiltinModule("node:sqlite")` (`DatabaseSync`). Ativa `foreign_keys`, WAL e `busy_timeout`; cria o diretório do arquivo. Caminho: `ORVYX_DB_PATH` (padrão `./data/orvyx.db`).
- **D1 (`database/d1.ts`):** legado em transição; embrulha o binding `DB`; `execStatements` usa `batch` atômico. Nunca é escolhido automaticamente: só funciona com `ORVYX_DB=d1` explícito (e falha com `D1_UNAVAILABLE` sem binding) ou pela rota temporária de exportação `app/api/admin/d1-export/route.ts`. Deve ser removido com o binding após a migração validada e o corte autorizado. `ORVYX_DB=supabase` nunca cai para D1/SQLite.
- **Supabase PostgreSQL (`database/postgres.ts`):** usa `pg` com a connection string do pooler em `SUPABASE_DB_URL` (somente servidor), pool padrão de 3 conexões (1–10), timeout de conexão de 10 s, TLS com verificação de certificado e hostname usando a raiz pública Supabase Root 2021 CA embutida em `database/supabase-ca.ts` (parâmetros `sslmode` da URL são removidos; `SUPABASE_CA_CERT` pode sobrescrever a âncora; `SUPABASE_DB_SSL_REJECT_UNAUTHORIZED=0` só para teste local) e `close()` aguarda `pool.end()`. Erros de conexão não causam fallback silencioso; `ORVYX_DB=d1` explícito falha com `D1_UNAVAILABLE` fora do runtime Cloudflare. Traduz `?` para `$1..$n` e `INSERT OR IGNORE` para `ON CONFLICT DO NOTHING`, normaliza parâmetros como o adaptador SQLite (booleanos → 0/1, `undefined` → `null`, objetos → JSON) e converte bigint/numeric em número. `execStatements` executa em transação única (BEGIN/COMMIT/ROLLBACK). Erros do driver viram códigos estáveis (`DATABASE_UNAVAILABLE`, `DATABASE_CONFLICT`, `DATABASE_FOREIGN_KEY`, `DATABASE_CONSTRAINT`, `DATABASE_PERMISSION`, `DATABASE_ERROR`) sem expor SQL, parâmetros ou credenciais; a API responde 503/409/400 conforme o caso.

## Fluxo do chat

1. `POST /api/chat` valida sessão, origem e corpo; `core/chat.ts` cria ou reutiliza a conversa, salva a mensagem do usuário e carrega até 12 turnos anteriores.
2. `core/engine.ts` delega ao `IntelligenceCore` (`intelligence/intelligence-core.ts`):
   - `TaskClassifier` identifica categoria, complexidade, intenção, formato pedido e capacidades necessárias;
   - `ProviderRegistry` lista motor local (sempre disponível) e provedores externos ativos com chave; provedor com erro de configuração recente fica indisponível para seleção até novo teste ou troca de chave/modelo;
   - `SmartRouter` pontua todos com `ProviderScoring` (indicadores observados neutros sem histórico) e ordena os elegíveis conforme a estratégia (`adaptive`, `local_first` ou `single`/manual);
   - `FallbackManager` executa o próximo candidato. No motor local (`core/local-engine.ts`), planos/Fios de Intenção, JSON, CSV, código, documento, matemática, memória, projetos, provedores, ajuda e saudação seguem as regras determinísticas e os agentes; em provedor externo, o `ContextManager` monta histórico, resumo, memória relevante e redige segredos antes da chamada HTTP;
   - `ResponseEvaluator` verifica a resposta e o `FallbackManager` tenta outro provedor em falha ou resultado inadequado, com no máximo 3 tentativas (até 2 provedores externos e o motor local como última rede);
   - `RoutingAnalytics` registra tentativas e decisão; o resultado inclui `routing` com provedor, motor, motivo, tempo, tentativas, custo estimado, categoria e avaliação.
3. O agente é executado por `runAgent`, que valida permissão da ferramenta, executa, registra `agent_executions` e retorna resumo, dados e limitações.
4. A resposta final é salva uma única vez em `messages` com metadados (`provider`, `model`, `intent`, `structured`, `agents`, `toolsUsed`, `threadId`, `limitations`, `notice`, `fallbackFrom`, `totalTokens`, `routing`).
5. Se a memória contextual está ativa, o contexto recente é salvo em `memories` (curto prazo, um registro por conversa, expiração de 7 dias).

Detalhes do roteamento, pontuação, avaliação, privacidade de contexto e registro de alterações estão em [INTELLIGENCE.md](INTELLIGENCE.md).

## Fios de Intenção

Estados: `pending`, `planning`, `running`, `awaiting_approval`, `completed`, `failed`, `cancelled`.

- `createThread` gera o plano em `core/planner.ts`, cria as etapas com `depends_on` em JSON (IDs reais) e inicia `runThread` por padrão.
- `runThread` faz claim atômico do fio e de cada etapa (`UPDATE ... WHERE status = ...`). Uma etapa só executa quando todas as dependências estão `completed`.
- Se a ferramenta exige aprovação (`project.create`, `project.archive`, `memory.delete`) e a etapa não tem `approved_at`, o fio para em `awaiting_approval` e a ferramenta não é executada.
- Etapa concluída só recebe `status = completed` quando o agente retorna `completed` com resumo não vazio; o objeto `result` guarda resumo, dados, limitações, `agentExecutionId`, `toolsUsed` e data.
- `approveThreadStep` registra a aprovação; `resumeThread` aprova e reexecuta; a rota `POST /api/threads/[id]/approve` aprova e já chama `runThread`. `cancelThread` marca pendentes/executando como `cancelled` e preserva resultados comprovados.
- `recoverInterruptedThreads` devolve fios `running`/`planning` estagnados para `pending` e etapas `running` para `pending`. `runThread` também recupera com `recoverStaleMs`.
- Fios `failed` podem ser retomados: apenas etapas `failed` voltam para `pending`. Fios `cancelled` não podem ser retomados.

## Autenticação, sessão e RLS

A autenticação própria foi mantida porque os hashes PBKDF2-SHA256 existentes não são importáveis para o Supabase Auth; substituí-la sem migração de senhas bloquearia as contas atuais. A migração para Supabase Auth (com reset de senha ou login híbrido) fica para uma etapa autorizada e com o projeto Supabase saudável. Todas as rotas privadas continuam protegidas por `requireUser()`/layout e por filtro `user_id` em cada consulta.

No PostgreSQL, a migração 5 ativa RLS em todas as tabelas e cria políticas `orvyx_owner_all` (`user_id = auth.uid()`; em `users`, `id = auth.uid()`), testadas com dois usuários em `tests/supabase.test.ts`. O servidor usa a conexão de serviço (não exposta ao navegador); a RLS protege o acesso via API Supabase com JWT de usuário e serve de defesa em profundidade. `anon` não tem privilégios nas tabelas da ORVYX, e `authenticated` não acessa `rate_limits` nem `_migrations`. Nenhuma chave `service_role` ou `SUPABASE_DB_URL` vai para o bundle do cliente.

- Cadastro: e-mail único, senha com 8+ caracteres, letras e números. Hash PBKDF2-SHA256 com sal aleatório de 16 bytes e 100.000 iterações.
- Sessão: token opaco aleatório de 32 bytes; apenas o hash SHA-256 é gravado em `sessions`. Cookie `orvyx_session` com `HttpOnly`, `SameSite=Lax`, `Path=/`, expiração de 30 dias e `Secure` quando a origem é HTTPS.
- Recuperação: código `XXXX-XXXX-XXXX-XXXX` de uso único; o hash fica em `users.recovery_code_hash`. Ao redefinir, um novo código é emitido e todas as sessões são encerradas. Gerar novo código exige a senha atual e invalida o anterior.
- Troca de senha: exige senha atual, invalida todas as sessões e emite uma nova para o solicitante.
- Exclusão de conta: exige senha; remove o usuário e, por cascata, os dados associados.

## Segurança de aplicação

- `assertSameOrigin` bloqueia mutações com `Origin` diferente do host/origem configurada (403).
- Rate limit fixo em `rate_limits` para cadastro, login, recuperação, chat, fios, conta e outras mutações.
- Cabeçalhos de segurança em `next.config.ts`: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; `poweredByHeader` desligado.
- Chaves de provedores: AES-256-GCM com chave derivada por SHA-256 de `ORVYX_ENCRYPTION_KEY`; payload `v1.<iv>.<ciphertext>`; nunca retornam pela API.
- Exportação de dados omite hashes de senha, código de recuperação e chaves de provedores.

## Interface

- Mobile-first: sidebar em telas largas, drawer e barra inferior em telas pequenas.
- Tema aplicado por `data-theme`, `data-accent` e `data-reduced-motion` no `<html>`, com persistência em `localStorage` e na conta.
- PWA: `public/manifest.webmanifest`, ícones PNG/SVG, `public/sw.js` (sem cache de `/api`, fallback `/offline`) e registro apenas em produção.

## Decisões de engenharia

- **Next.js 16.4.6 com OpenNext 1.20.12:** combinação compatível com o runtime de produção da Cloudflare. Next 16.5 com OpenNext 1.20.x gera Worker que falha com `ReferenceError: e is not defined` em `load-manifest.external.js`.
- **PBKDF2 em 100.000 iterações:** limite do runtime de produção da Cloudflare; o `wrangler dev` local não aplica esse limite.
- **Sem dependências nativas:** `node:sqlite` e Web Crypto permitem o mesmo código em Node e Workers. O adaptador Supabase usa `pg` (servidor) e só é carregado quando configurado.
- **Sem e-mail:** recuperação por código de uso único, exibido uma única vez.
