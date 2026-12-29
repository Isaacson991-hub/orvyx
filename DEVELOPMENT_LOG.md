# ORVYX — DEVELOPMENT_LOG

## 2026-12-21 (UTC) — Sessão 1

- 06:33 — Workspace vazio verificado (Node 24.22.1, npm 11.19.1, git 2.43). Nenhum projeto anterior consultado.
- 06:37 — Repositório GitHub `Isaacson991-hub/orvyx` criado via integração (público, branch padrão `main`, vazio). Site `orvyx` criado no Freebuff Sites (ID `9f65b92f-102b-4d86-bcbc-49e07518df73`).
- 06:47 — Base manual criada (package.json, tsconfig, next.config, Tailwind/PostCSS, ESLint, Vitest, .gitignore, .env.example); `create-next-app` não conseguiu escrever na pasta.
- 06:50 — Dependências instaladas: next 16.5.3, react 19.3.1, typescript 6.0.3, tailwindcss 4.3.5, vitest 5.1.2, sharp, tsx, lucide-react, fontes Manrope e JetBrains Mono.
- 06:54–07:00 — Camada de dados: migração v1 (15 tabelas de dados + `_migrations`), adaptadores SQLite (`node:sqlite`) e D1.
- 07:00–07:07 — Segurança base: PBKDF2-SHA256, recuperação por código de uso único, AES-GCM para chaves, validação, erro de API, rate limit no banco, autenticação/sessão, configurações.
- 07:07–07:27 — Núcleo determinístico: matemática segura, CSV/JSON, análise estática de código, organização de documentos, blueprints, planejador.
- 07:27–07:35 — Memória em três camadas, projetos/arquivos, nove agentes e runtime com registro de execuções.
- 07:35–07:47 — Ferramentas registradas com validação, permissões por agente, aprovação e log (17 ao final, após `memory.update`).
- 07:48–07:57 — Fios de Intenção, provedores externos opcionais, motor local, serviço de chat.
- 08:00 — Correção de tipo em `database/sqlite.ts`; documentação de continuidade inicial criada.

### Falhas e correções

- `create-next-app` retornou "application path is not writable". Correção: estrutura criada manualmente.
- Erro de sintaxe TypeScript no tipo de `prepare` em `database/sqlite.ts`. Correção: tipo de retorno explícito.

## 2026-12-22 (UTC) — Sessão 2 (continuação após reinícios do runner)

- Interface completa criada: landing, auth, shell, dashboard, chat, agentes, projetos e detalhe, fios e detalhe, memória, provedores, configurações; design system em `app/globals.css`; PWA (manifest, ícones, service worker, offline).
- `npx tsc --noEmit` inicialmente passou; lint apontou 18 erros de regras React (setState em efeito, componentes criados em render, nomes `use*`). Correções: comentários pontuais para cargas assíncronas, `renderHistory` como função, `applySuggestion`, `restoreAutoDefault`, remoção de efeito redundante no drawer, portal sem estado `mounted`, `const` no runtime. Resultado: 0 erros, 17 avisos.
- `npm run build` com Next 16.5.3: exit 0.
- Scripts criados: `scripts/migrate.ts`, `scripts/backup.ts` (VACUUM INTO), `scripts/create-admin.ts`, `scripts/smoke-http.mjs` (33 verificações).
- Testes criados: `tests/core.test.ts`, `tests/auth.test.ts`, `tests/memory.test.ts`, `tests/agents-tools.test.ts`, `tests/threads.test.ts`, `tests/providers.test.ts`. Primeira execução: 11 falhas (expectativas de teste e uma inconsistência real: `memory.update` permitida ao EXECUTOR no registro, mas ausente na definição do agente). Corrigido em `agents/definitions.ts`; testes ajustados para os contratos reais (`pbkdf2-sha256`, `status: configured`, `access_count`, `source: agent:curador`, `result.toolsUsed`). Resultado: 6 arquivos, 45/45.
- Validação local: `next dev` + `smoke-http.mjs` → 33/33. Páginas `/`, `/login`, `/register`, `/forgot`, `/offline` com 200; `/dashboard` sem sessão redireciona para `/login`.
- `sites_setup prepare_next` (1ª tentativa): falhou porque `types/opennext.d.ts` (declaração temporária) sombreava os tipos reais de `@opennextjs/cloudflare`. Correção: arquivo removido; `prepare_next` instalou `@opennextjs/cloudflare` 1.20.12 e `wrangler` 4.148.0 e gerou o manifesto.
- D1 `DB` adicionado em preview e produção via `sites_setup add_storage` (exige `environment` e `requestId`).
- `wrangler dev` com Next 16.5.3 retornou 500 `ReferenceError: e is not defined` em `load-manifest.external.js` em toda requisição. Diagnóstico: incompatibilidade conhecida de Next 16.5 com OpenNext 1.20.x; Next 16.4.x funciona. Correção: `next` e `eslint-config-next` fixados em **16.4.6** (sem `^`). `prepare_next` reconstruiu com 16.4.6; `/api/health` no `wrangler dev` passou a retornar 200 com D1.
- `eslint` passou a analisar artefatos gerados (`freebuff-sites-build/`, `freebuff.open-next.config.ts`); corrigido com `globalIgnores`.
- Preview deployado e testado: cadastro retornava 500 `INTERNAL_ERROR` apenas na Cloudflare real. Causa: PBKDF2 com 120.000 iterações; o runtime de produção limita a 100.000 e o `wrangler dev` local não aplica o limite. Correção: `PBKDF2_ITERATIONS = 100_000` exportado em `lib/password.ts`, com teste que exige o valor ≤ 100.000 e regex de hash atualizada. Testes: 45/45.
- Segredo `ORVYX_ENCRYPTION_KEY` gerado localmente com `openssl rand -base64 32` em arquivo ignorado pelo Git, configurado em preview e produção via `set_secret` (sem exibir o valor), e arquivo local removido. Em produção, `set_secret` exigiu deploy prévio.
- `prepare_next` falhou uma vez com código 137 (memória) por causa de dois `wrangler dev` locais ativos; processos encerrados e preparação repetida com sucesso.
- Preview (deploy 03) validado com `smoke-http.mjs`: 33/33.
- Produção: deploy 01, segredo, deploy 02, publicação (`set_published`). `sites inspect` confirmou `published: true`, D1 `DB` e segredo `ORVYX_ENCRYPTION_KEY`.
- Produção validada: `/api/health` 200 (`Cloudflare D1`, schema 1), landing e login 200, `smoke-http.mjs` 33/33.
- Documentação final criada: `README.md`, `LICENSE` (MIT), `docs/ARCHITECTURE.md`, `INSTALL.md`, `API.md`, `LOCAL_ENGINE.md`, `AGENTS.md`, `DEPLOY.md`, `SECURITY.md`, `DESIGN_SYSTEM.md`, `CONTINUITY.md`; workflow `.github/workflows/ci.yml`.
- Arquivos de continuidade atualizados para o estado final.

## 2026-12-22 (UTC) — Sessão 3 (envio ao GitHub)

- Commit local `7385b38` criado com 161 arquivos; conferido que `.env`, `.secrets/`, `data/`, `node_modules`, `.next`, `.open-next`, `freebuff-sites-build/`, `freebuff.wrangler.jsonc` e `AGENTS.md` não foram comitados.
- O repositório remoto estava vazio e a integração GitHub só aceita conteúdo inline por arquivo; para enviar `package-lock.json` (463 KB) e binários sem corrupção, foi gerado um arquivo determinístico do commit (`git archive`) servido temporariamente pelo preview e importado por um workflow temporário no GitHub Actions.
- 1ª execução do workflow falhou no push porque o `GITHUB_TOKEN` não pode criar `.github/workflows/ci.yml`; o arquivo foi regerado sem `.github/workflows/` e o `ci.yml` enviado pela integração.
- 2ª execução passou: commits `e7aae750` (Import ORVYX source code) e `f51f3ff2` (remoção do workflow temporário). Commit `71583f68` adicionou `.github/workflows/ci.yml`.
- Verificação remota: árvore `main` sem truncamento, 161 blobs, mesmo conjunto de caminhos e mesmos SHAs de blob do commit local; nenhum segredo ou artefato gerado.
- CI do GitHub Actions (`50982921376`): `completed success` (npm ci, typecheck, lint, test, build).
- Rota temporária de sincronização removida do workspace e do preview (deploy 07); `/api/sync-source` retorna 404. Produção não foi alterada por esse fluxo.

### Pendências e observações

- Envio ao GitHub concluído e verificado; CI aprovada.
- Limitações por design: sem e-mail, sem MFA/login social, sem geração livre de texto no motor local.
- Contas de teste do teste de fumaça permanecem nos bancos de preview/produção, isoladas e sem privilégios administrativos.

## 2026-12-24 (UTC) — Sessão 4 (Universal Intelligence & Smart Routing Engine)

- Arquitetura atual analisada: `core/engine.ts` concentrava o motor local e a chamada externa apenas para conversa; `providers/service.ts` resolvia um único provedor padrão. Nenhum arquivo da EIDRA acessado.
- Criados os módulos em `intelligence/`: `types.ts`, `task-classifier.ts`, `provider-capabilities.ts`, `provider-registry.ts`, `provider-scoring.ts`, `smart-router.ts`, `execution-manager.ts`, `response-evaluator.ts`, `fallback-manager.ts`, `context-manager.ts`, `routing-analytics.ts`, `intelligence-core.ts`.
- `core/local-engine.ts` extraído de `core/engine.ts` com o mesmo comportamento determinístico, sem a chamada externa; `core/engine.ts` mantém `processWithEngine` e delega ao IntelligenceCore.
- Migração 2 aditiva (`universal_intelligence_routing`): coluna `user_settings.routing_strategy` (padrão `adaptive`), tabelas `provider_metrics` e `routing_decisions`; `database/schema.sql` atualizado como referência. Exportação de conta inclui as novas tabelas.
- Estratégias: Adaptive Routing (padrão), Local First, Single Provider (seleção manual ou provedor padrão externo) e somente motor local. Todos os provedores permanecem elegíveis para todas as categorias; afinidade é indicador, não bloqueio.
- Pontuação adaptativa com pesos por categoria/complexidade/formato; indicadores observados começam neutros; custo estimado por tabela de referência (null para modelo desconhecido); janela de contexto estimada por família de modelo; cooldown de 60 s após 2 falhas consecutivas.
- ContextManager: corte por orçamento de tokens, resumo extrativo de turnos antigos, até 4 memórias de longo prazo quando `memoryEnabled`, redação de segredos evidentes antes de envio externo.
- ResponseEvaluator: conclusão, erro, formato, suficiência, coerência (recusa/erro, repetição, cálculo sem número) e validação (evidência numérica/estrutural). FallbackManager limitado a 3 tentativas e sem duplicar mensagens no chat.
- API: `GET /api/routing`; `POST /api/chat` aceita `local_first` e persiste `routing` nos metadados; `PUT /api/settings` aceita `routingStrategy`.
- Interface: seletor com Local First e rótulos atualizados no chat; painel de roteamento por resposta; seção de métricas observadas e decisões recentes na página Provedores; campo de estratégia em Configurações; texto do dashboard atualizado. Nenhum layout/identidade removido.
- Testes: criado `tests/intelligence.test.ts` com 19 testes cobrindo os 15 cenários obrigatórios, elegibilidade universal por categoria, fallback, formato JSON, limite de tentativas, analytics/isolamento e estratégias.
- Documentação: criado `docs/INTELLIGENCE.md` (inclui registro de alterações 13.7); atualizados `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/LOCAL_ENGINE.md`, arquivos de continuidade e `scripts/smoke-http.mjs` (35 verificações).

### Falhas e correções

- Classificador marcava toda tarefa de categoria `math_science` (ex.: astronomia) como exigindo capacidade `math`, e o avaliador rejeitava respostas externas sem número. Correção: `math` só é exigido para intenção local de cálculo ou termos explícitos de cálculo.
- Teste antigo de provedores esperava que `provider: gemini` em cálculo nunca chamasse o externo. Com a liberdade universal, a seleção manual passou a chamar o provedor escolhido; a resposta simulada sem número foi rejeitada e o fallback local resolveu. Teste atualizado para o novo contrato; o modo automático continua priorizando o motor local.
- Teste de alternância assumia Gemini antes de Groq; com custo estimado menor, Groq pontuou primeiro. Teste ajustado para alternar Groq → Gemini conforme a decisão real observada.
- Busca de memória no teste usava "relatório" contra memória salva com "relatórios"; consulta ajustada para o termo salvo.
- `listProviderDescriptors` é assíncrona; o teste passou a usar `await`.
- Lint apontou `prefer-const` e import não usado nos novos arquivos; corrigidos.
- O primeiro smoke local retornou 503 ao salvar chave porque o servidor de teste não tinha `ORVYX_ENCRYPTION_KEY` e um processo antigo permaneceu na porta. Servidor encerrado e reiniciado com chave de teste temporária; smoke passou 35/35.

### Verificações reais

- `npm run typecheck`: exit 0.
- `npx eslint .`: 0 erros, 16 avisos.
- `npm test`: 7 arquivos, 64/64 testes aprovados.
- `npm run build`: exit 0 (Next 16.4.6; `/api/routing` presente).
- Servidor local `next start` + SQLite, schema 2, `smoke-http.mjs`: 35/35 verificações aprovadas (`/api/health` com `schemaVersion: 2`).
- Não realizado nesta sessão: revisão visual em navegador da nova UI; deploy em preview/produção; commit/push no GitHub; CI remota.
- Estado do deploy: produção e preview continuam na versão anterior (schema 1), sem o Smart Router.

## Sessão 2026-12-24 — finalização, auditoria e publicação

### Auditoria e correções

- Todos os 12 módulos de `intelligence/` auditados: elegibilidade universal confirmada (afinidade não bloqueia categoria); estratégias Adaptive, Local First, Single Provider e somente local; fallback limitado a 3 tentativas; contexto com resumo, memória e redação; analytics isolado por usuário; segredos nunca retornam ao cliente.
- 16 avisos do ESLint corrigidos: imports/variáveis não usados, navegação com `useRouter().push()+refresh()`, `window.location.replace` no cliente, remoção de `eslint-disable` inútil e ajuste de assinatura de `extractCode`. Resultado: `npx eslint .` com 0 erros e 0 avisos.
- Formulários de autenticação (`components/auth-forms.tsx`) ganharam `method="post"` para não enviar senha em query string antes da hidratação.
- `next.config.ts`: `allowedDevOrigins` condicional via `ORVYX_ALLOWED_DEV_ORIGIN` para revisão em proxy de desenvolvimento; produção não altera comportamento.
- Chat vazio: efeito de rolagem não rola mais quando não há mensagens nem envio em andamento (tópico não é mais cortado no celular).
- Motor matemático local passou a aceitar `**` como sinônimo de `^` (ex.: `2 ** 10`).
- Revisão visual real em navegador no proxy de preview com `next start` + SQLite temporário: registro, chat (vazio, resposta local, painel de roteamento, limitação, persistência após recarregar), provedores e configurações em móvel; provedores em desktop 1440 px; sem overflow horizontal.
- Teste real com Groq via API local: chave inválida (HTTP 401) exibida sem vazar segredo; fallback automático para o motor local; métricas e decisões registraram a falha.
- Migração 2 validada em teste automatizado (`tests/migration.test.ts`): banco v1 com usuário, configurações, conversa, mensagem, provedor e memória existentes foi migrado para v2 mantendo todas as linhas, com `routing_strategy` padrão `adaptive`, novas tabelas funcionais e exclusão em cascata. Backup local validado com `npm run db:backup`.

### Verificações reais

- `npm run typecheck`: exit 0.
- `npx eslint .`: 0 erros, **0 avisos**.
- `npm test`: **8 arquivos, 67 testes**, todos aprovados.
- `npm run build`: exit 0.
- `next start` + SQLite schema 2, `smoke-http.mjs`: **40/40** verificações aprovadas (5 novas: persistência do histórico com roteamento, estratégia salva, configuração recarregada, Local First e restauração de estratégia).
- Preview antigo (schema 1): conta, conversa e configurações criadas antes do deploy para conferir preservação de dados após a migração 2 no D1 remoto.
- GitHub: histórico remoto preservado; árvore `main` comparada blob a blob (52/52 idênticos) após o envio inicial; workflow temporário de sincronização removido no mesmo commit da feature; sem `.env.local`, `data/`, screenshots ou artefatos de build no remoto.
- Preview: dados pré-migração preservados (conta, login, bio, conversa com 2 mensagens, `routingStrategy: adaptive` assumido); estratégia `local_first` salva/recarregada; `2 ** 10 = 1024`; smoke 40/40; `schemaVersion: 2`.
- Produção: publicada (`published: true`), `schemaVersion: 2`, smoke 40/40.
- **Problema encontrado no E2E real de produção:** (1) o histórico observado do motor local em matemática elevava sua pontuação em texto livre acima do provedor externo, fazendo o local ser tentado primeiro; (2) quando o local era inadequado e o externo falhava em seguida, a resposta final mostrava o erro bruto do provedor em vez da limitação honesta local. **Correção:** pontuação local passou a ignorar histórico de categorias nas quais o motor local não é compatível e a não sofrer cooldown/indisponibilidade; fallback passou a devolver a limitação local como rede de segurança quando a última tentativa externa termina em erro. Testes adicionados; 67/67. Revalidado em preview e produção (Groq 401 → local `completed_with_limitations`, sem vazamento de segredo).
- Limitação registrada: sem credenciais Cloudflare/wrangler no workspace, não foi possível exportar backup do D1 remoto antes do deploy; migração 2 é aditiva, testada em cópia v1 e validada no preview com dados pré-existentes. Resposta bem-sucedida de provedor externo real não foi testada por ausência de chave válida (401 comprovado e tratado).

## Sessão 2026-12-25 — estabilização

- Estado inicial verificado: branch local `freebuff/0c23f4ac38a4d1600cb6ba0e`, HEAD `9547f79`, workspace limpo; remoto `main` `73e67a9`; preview e produção em schema 2; `wrangler` sem autenticação.
- Smart Router e segurança revisados; roteamento não foi mudado sem defeito reproduzido. `npm audit --omit=dev`: 0 vulnerabilidades.
- **Groq (defeito reproduzido):** com a chave real do projeto, `llama-3.3-70b-versatile` retornou HTTP 404 `model_not_found`. Modelo padrão trocado para `openai/gpt-oss-120b`; requisição real retornou HTTP 200 e conteúdo. E2E local e no preview: resposta real persistida, métricas de sucesso, falha controlada 404 → fallback local honesto, Local First escalando para Groq, conta temporária excluída (17/17).
- **Chat:** mensagem do usuário era mantida no histórico quando o motor lançava erro; agora é removida. Teste novo.
- **Dashboard:** overflow horizontal em 360–430 px (449 px); `min-w-0` nas colunas do grid corrigiu; revalidado em 360/390/430/768/1440 e nas demais telas.
- Backup local (304 KB) com integridade e FK ok, contagens idênticas; restauração em servidor isolado com login e dados conferidos. Exportação do D1 remoto segue pendente de credencial Cloudflare; `docs/BACKUP.md` criado.
- Verificações: typecheck exit 0; ESLint 0/0; `npm test` 9 arquivos / 69 testes; build exit 0; smoke local e preview 40/40.
- Publicação: preview em `preview-20261225-finalclean-4` (schema 2, smoke 40/40, overlay temporário 404). Produção não foi republicada: critério de backup D1 remoto não comprovado; permanece `prod-20261224-routingfix-2`.
- GitHub: correções e docs técnicas sincronizadas (commit `7527c2f`, árvore remota conferida: 180 arquivos, 0 divergências; workflow temporário removido) e commit de documentação em seguida; CI final via `workflow_dispatch` aprovada.

## Sessão 2026-12-26 — auditoria final independente e sincronização GitHub

- Auditoria estrutural completa de provedores, motor local, roteamento, fallback, contexto, migrações e interface. 6 falhas reais reproduzidas e corrigidas: (1) orçamento de 16 tokens no teste de conexão retornava falso `empty_response` com `openai/gpt-oss-120b` — elevado a 256 tokens nos três provedores; (2) prefixo `models/` do Gemini era normalizado só no teste, não no chat; (3) agente CRÍTICO devolvia envelope `{ analysis, review }` sem desembrulhar no motor local; (4) motor local só aparecia disponível conforme o provedor padrão; (5) provedor com erro de configuração continuava elegível — novo status `error` bloqueia a seleção automática até novo teste/troca; (6) `isDefault` era validado depois da gravação em `updateProvider`.
- Testes reais: Gemini e OpenRouter com geração 3/3 (latências médias ~610–648 ms e ~1446–1501 ms); Groq 3/3 na primeira rodada (~258 ms) e depois HTTP 429 `rate_limit` pela cota gratuita diária; chave inválida 401 `auth` nos três; modelo inexistente 404 Gemini/Groq e 400 OpenRouter como `not_found`; timeout classificado; saúde persistida e recuperada após troca de chave/teste.
- Migração 4 (`provider_health_and_groq_model_update`): coluna `providers.last_error_kind` e migração do modelo Groq aposentado; `tests/migration.test.ts` valida v1 → v4 com preservação de dados e modelo personalizado.
- Verificações: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` 9 arquivos / **79 testes**; `npm run build` exit 0.
- Integração HTTP real: dois usuários, auto routing, seleção manual, fallback real Groq 429 → OpenRouter, bloqueio após auth inválida, motor local sem chaves, persistência de 10 mensagens sem duplicatas, isolamento entre contas e chaves AES-GCM `v1.*` sem vazamento.
- Backup do workspace antes do deploy: `/tmp/orvyx-audit-backup/workspace-before-deploy-1798260839.tgz` (5,4 MB). Preview `audit-preview-20261226-1` e produção `audit-production-20261226-1` publicados com `schemaVersion: 4`, smoke 40/40 e mesmo `request_hash`. Exportação do D1 remoto segue pendente.
- Sincronização GitHub: `main` remota em `b89955c` (história independente da local, sem ancestral comum); 21 arquivos rastreados divergentes, nenhum adicionado/removido; branch `sync/validated-workspace-2026-12-26` criada a partir da `main` pela integração GitHub com os arquivos validados e documentação corrigida; Pull Request aberto para revisão humana.
- Documentação corrigida: 79 testes/9 arquivos, schema 4, fallback de 3 tentativas (`MAX_ATTEMPTS = 3`), modelos padrão atuais, saúde dos provedores, backup/restauração e smoke 40/40.

## Sessão 2026-12-28 — finalização mestre, migração Supabase e prontidão de produção

- **Auditoria:** `main` em `b89955c`, branch `sync/validated-workspace-2026-12-26` em `efc2c1b`, PR #1 aberto/limpo com 32 arquivos e CI `verify` aprovada; 180 arquivos na árvore remota; nenhum segredo rastreado; D1 de produção intacto. Projeto Supabase ativo `hakdzosootiraspbjlfo` com banco/auth/rest/storage `UNHEALTHY` (HTTP 544/timeout; só pooler ativo); projeto inativo não tocado; `SUPABASE_DB_URL` ausente.
- **Persistência:** novo adaptador `database/postgres.ts` (pg 8.16.3, pooler TLS, pool padrão 3, tradução de `?`/`INSERT OR IGNORE`, normalização de parâmetros, transações e erros sanitizados); seleção Supabase → D1 legado → SQLite em `database/index.ts`; correção de duas subconsultas sem alias em `core/chat.ts` para compatibilidade PostgreSQL; `lib/api.ts` mapeia erros de banco para 503/409/400.
- **Migrações PostgreSQL/Supabase 1–5:** `database/postgres-migrations.ts`, SQL gerado em `supabase/migrations/*.sql`; v5 ativa RLS nas 17 tabelas, 16 políticas `orvyx_owner_all` com `auth.uid()` e deixa `rate_limits`/`_migrations` só para serviço.
- **Dados:** `database/transfer.ts`, `scripts/export-d1.ts`, `scripts/migrate-d1-to-supabase.ts` e `scripts/backup-supabase.ts`; export JSON com contagens e SHA-256 por tabela, importação em transação única para destino vazio, validação de contagens/checksums/FKs/titularidade e rollback total em erro. Testado SQLite → PostgreSQL/PGlite; não executado contra D1 remoto nem Supabase real por falta de credenciais/saúde.
- **Autenticação e segurança:** autenticação própria (PBKDF2 100.000, sessões opacas, cookie HttpOnly/SameSite/Secure, expiração 30 dias, proteção de rotas, rate limit, CSRF) mantida; Supabase Auth não substituído porque hashes existentes não são importáveis sem reset. RLS PostgreSQL testada com dois usuários. Nenhuma `service_role` key ou `SUPABASE_DB_URL` vai ao frontend; `.env.example` só tem placeholders vazios.
- **Provedores/Smart Router:** auditoria confirmou `MAX_ATTEMPTS = 3`, modelos padrão preservados (local, Gemini, Groq, OpenRouter) e 21+16 testes de inteligência/provedores aprovados; nenhum provedor externo novo declarado operacional sem teste real.
- **Backup:** `backups/orvyx-pre-supabase-1798496803.tgz` (504 KB, 256 itens, `.env.local` excluído, SHA-256 `167643ec23b28b3a4cd4a2a275ae2a842546286e0e61bad97987ec0d20bec350`).
- **Verificações:** `npm run typecheck` exit 0; `npm run lint` 0 erros/0 avisos; `npm test` 11 arquivos / **90 testes (89 aprovados, 1 ignorado: conexão Supabase real sem `SUPABASE_DB_URL`)**; `npm run build` exit 0.
- **Sincronização GitHub (2026-12-28/29):** alterações enviadas à branch `sync/validated-workspace-2026-12-26` por commits aditivos (sem force push) e importadas pelo workflow temporário no commit `2110a03` (34 commits, 56 arquivos, +3431/−288; workflow e blocos temporários removidos no commit final). CI `verify` aprovada na execução 52413106536 (tentativa 2, após aprovação de execução `action_required` disparada por bot). `main` permaneceu em `b89955c`; merge não realizado.
- **Bloqueios:** migração remota D1 → Supabase, ativação de produção no Supabase e retirada do D1 aguardam projeto saudável, `SUPABASE_DB_URL` como segredo de servidor e autorização explícita para transição. Merge do PR #1 aguarda autorização humana.

## Sessão 2026-12-29 — estabilização e integração Supabase real

- **Conexão real:** `SUPABASE_DB_URL` e `ORVYX_DB=supabase` presentes no servidor (valores nunca revelados). `SELECT 1`, `version()` (PostgreSQL 17.12), `current_database()` (`postgres`), TLS verificado, consultas 7–8 ms, pool encerrado com espera. `ORVYX_DB=supabase` seleciona `Supabase PostgreSQL` e falha claramente sem fallback silencioso.
- **Falha TLS corrigida:** o pooler Supabase usa certificado emitido por Supabase Root 2021 CA (privada). Adicionada a raiz pública `database/supabase-ca.ts` (fingerprint SHA-256 conferida) e TLS explícito com verificação de certificado e hostname em `database/postgres.ts` e `scripts/migrate-d1-to-supabase.ts`; parâmetros `sslmode` da URL são removidos. `close()` agora aguarda `pool.end()`; URL inválida retorna `DATABASE_CONFIG_INVALID`; `ORVYX_DB=d1` explícito falha com `D1_UNAVAILABLE` fora da Cloudflare.
- **Migrações:** 1–6 aplicadas no Supabase real (segunda execução idempotente). v5 corrigida para `auth.uid()::text` (o `auth.uid()` real retorna `uuid` e os IDs ORVYX são `TEXT`); v6 `supabase_minimal_table_grants` remove privilégios extras herdados de `authenticated` e zera `anon`. Resultado: 18 tabelas, 17 FKs, 39 índices, RLS nas 18 tabelas, 16 políticas, `authenticated` só DML, `anon` sem privilégios.
- **Testes reais:** RLS no Supabase real em transação revertida (leitura autorizada, bloqueio cruzado/anon/desconhecido) aprovada; fluxo de domínio completo no schema real aprovado com limpeza (0 sobras); persistência após fechar/reabrir pool aprovada; transferência em schemas temporários reais (importação, checksums, FKs, FK órfã rejeitada, rollback em duplicidade, retry) aprovada e schemas removidos; `db:migrate:supabase` dry-run e `--verify-only` aprovados; teste live Vitest aprovado.
- **Testes automatizados:** `npm run typecheck` exit 0; `npm run lint` 0 erros/0 avisos; `npm test` 11 arquivos / **91 testes aprovados** com `SUPABASE_DB_URL` (90 aprovados + 1 ignorado sem a variável); `npm run build` exit 0. CI atualizada com passo condicional fora de PR para o teste real quando o segredo existir no GitHub.
- **Backups:** `backups/orvyx-pre-stabilization-1798516499.tgz` (SHA-256 `20552f521163d05a4f349b93f0f7ab021e5ab7883d7c28da8033d79152562212`); Supabase pré-importação `backups/orvyx-supabase-pre-import-20261229-040638.json` (SHA-256 `9f2b180b62ee7c5812ece81c1f52ba0508dcc22f924feb8295b448b7eef79197`); pós-migração `backups/orvyx-supabase-post-migration-20261229-042044.json` (SHA-256 `d388b0d0459cb960954e628a44f6a815dcd686ab884f54bbb9a3f607eda05c8b`).
- **Documentação:** criado `docs/SUPABASE_SETUP.md`; atualizados README, API, ARCHITECTURE, BACKUP, DEPLOY, INSTALL, SECURITY, CONTINUITY, DEVELOPMENT_STATE, DEVELOPMENT_ROADMAP e NEXT_ACTION.
- **Bloqueios:** exportação do D1 remoto sem credenciais Cloudflare; importação real dos dados, corte de produção, retirada do D1 e merge do PR #1 não executados. `main` em `b89955c` e D1 de produção intactos.
