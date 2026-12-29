# ORVYX — DEVELOPMENT_STATE

Atualizado em: 2026-12-29 (UTC)

## Objetivo geral

Construir a ORVYX, uma plataforma de inteligência artificial autônoma, local-first e modular, com identidade, código, banco, repositório e publicação próprios. O produto funciona sem chaves de API e sem internet no modo local.

## Regra de independência

Nenhum arquivo, código, banco, histórico ou configuração da EIDRA ou de projetos anteriores foi acessado, clonado ou reutilizado. Todo o código foi escrito do zero nesta sessão.

## Estado atual

**Sessão 2026-12-29 (estabilização e integração Supabase real):** conexão PostgreSQL real validada no projeto `hakdzosootiraspbjlfo` (PostgreSQL 17.12, pooler TLS com Supabase Root 2021 CA, consultas ~7–8 ms); corrigido TLS do adaptador e do script de migração; corrigido cast `auth.uid()::text` nas políticas RLS; migração 6 reduz privilégios de `authenticated` a SELECT/INSERT/UPDATE/DELETE e zera `anon`; `close()` aguarda `pool.end()`; `ORVYX_DB=d1` explícito falha fora da Cloudflare; URL inválida retorna `DATABASE_CONFIG_INVALID`. Migrações 1–6 aplicadas no Supabase (schema **6**, 18 tabelas, 17 FKs, 39 índices, 18 tabelas com RLS, 16 políticas), dados públicos vazios. Testes reais: RLS aprovada, fluxo completo de domínio no Supabase real aprovado com limpeza, transferência/checksums/FKs/rollback em schemas temporários reais aprovados, dry-run e `--verify-only` aprovados. Suíte local com teste live: **11 arquivos / 91 testes aprovados**; sem `SUPABASE_DB_URL` na CI, 90 aprovados + 1 ignorado. Produção e D1 intactos; importação real bloqueada pela exportação do D1 remoto (sem credenciais Cloudflare); merge e corte aguardam autorização. **Sessão 2026-12-28 (finalização mestre, Supabase e prontidão de produção):** adaptador PostgreSQL/Supabase em `database/postgres.ts` (Supabase principal quando `SUPABASE_DB_URL` existe, D1 como fallback legado, SQLite local), migrações PostgreSQL 1–5 (`database/postgres-migrations.ts` e `supabase/migrations/`), schema Supabase **5** com RLS em 17 tabelas e 16 políticas `orvyx_owner_all` (`auth.uid()`); exportação/importação verificável D1 → Supabase com contagens, checksums SHA-256, FKs, checagem de titularidade e rollback transacional; autenticação própria mantida por compatibilidade (Supabase Auth não substituído sem migração de hashes); suíte com **11 arquivos / 90 testes (89 aprovados + 1 teste real do Supabase ignorado sem `SUPABASE_DB_URL`)**, incluindo PGlite real para RLS, isolamento e aplicação; backup local `backups/orvyx-pre-supabase-1798496803.tgz` (504 KB, SHA-256 `167643ec23b28b3a4cd4a2a275ae2a842546286e0e61bad97987ec0d20bec350`); PR #1 foi atualizado na branch `sync/validated-workspace-2026-12-26` com a migração Supabase (no commit `2110a03`: 34 commits, 56 arquivos, +3431/−288; CI `verify` aprovada na execução 52413106536, tentativa 2 após aprovação da execução), `main` permanece em `b89955c` e o D1 de produção está intacto. **Bloqueado:** projeto Supabase conectado `hakdzosootiraspbjlfo` com banco/auth/rest/storage `UNHEALTHY` e ausência de `SUPABASE_DB_URL`; migração remota, restauração real, corte de produção e desativação do D1 aguardam autorização e credenciais saudáveis. **Sessão 2026-12-26 (auditoria final independente e sincronização):** 6 falhas reais corrigidas (orçamento mínimo de 256 tokens no teste de conexão dos três provedores, normalização do prefixo `models/` do Gemini também no chat, desembrulho de `{ analysis, review }` do CRÍTICO no motor local, motor local sempre disponível, status `error` para erro de configuração bloqueando seleção automática e validação de `isDefault` antes da gravação); `npm test` com **9 arquivos / 79 testes**; testes reais de Gemini, Groq e OpenRouter; migração 4 (`providers.last_error_kind` e modelo Groq `openai/gpt-oss-120b`); preview `audit-preview-20261226-1` e produção `audit-production-20261226-1` com `schemaVersion: 4` e smoke HTTP **40/40**; documentação corrigida (79 testes, schema 4, fallback de 3 tentativas, modelos padrão). **Sessão 2026-12-25 (estabilização):** Smart Router e segurança auditados sem alterar roteamento sem defeito; Groq validado com resposta real (`openai/gpt-oss-120b`, modelo padrão corrigido de `llama-3.3-70b-versatile` que retornava 404); mensagem órfã do chat removida em falha do motor; overflow horizontal do dashboard corrigido (`min-w-0`); backup local (304 KB) e restauração isolada comprovados; 9 arquivos / 69 testes; smoke local e preview 40/40; preview `preview-20261225-finalclean-4`; GitHub sincronizado (180 arquivos, 0 divergências); CI final aprovada. **Produção não foi republicada**: backup/exportação do D1 remoto segue pendente de credencial Cloudflare (ver `docs/BACKUP.md`) e bloqueia o deploy de produção. **Sessão 2026-12-24 (finalização):** Universal Intelligence & Smart Routing Engine auditado, 16 avisos do ESLint zerados, revisão visual em navegador (desktop e móvel) concluída, bug de rolagem do chat vazio corrigido, potência `**` aceita pelo motor local, migração 2 testada sobre banco v1 com preservação de dados, testes ampliados (67 testes, smoke 40/40), correção de pontuação/fallback encontrada no teste real de produção, GitHub sincronizado e preview/produção publicados com schema 2 e validados.

- **Produção:** https://orvyx-b20gfr.freebuff.site.
- **Preview:** https://orvyx-b20gfr-preview.freebuff.site.
- **Repositório:** https://github.com/Isaacson991-hub/orvyx (branch `main`).
- **Site ID:** `9f65b92f-102b-4d86-bcbc-49e07518df73`.

## Arquitetura

- **Interface:** Next.js 16.4.6 (App Router), React 19.3.1, TypeScript 6.0.3, Tailwind CSS 4.3.5, mobile-first, PWA.
- **API:** route handlers REST em `app/api/**`, respostas `{ ok, data | error }`, `no-store`.
- **Inteligência:** `intelligence/` — IntelligenceCore, SmartRouter, ProviderRegistry, ProviderCapabilities, TaskClassifier, ProviderScoring, ExecutionManager, ResponseEvaluator, FallbackManager, ContextManager, RoutingAnalytics. `core/engine.ts` mantém o contrato e delega ao IntelligenceCore.
- **Núcleo local:** `core/local-engine.ts` — motor local determinístico, matemática segura, CSV/JSON, análise estática, documentos, planejamento. O motor local é candidato do roteador, não apenas fallback; não simula LLM.
- **Agentes:** `agents/` — nove agentes funcionais com ferramentas restritas e registro de execuções.
- **Memória:** `memory/` — curto prazo, longo prazo e operacional no banco, isoladas por usuário.
- **Fios de Intenção:** `threads/` — etapas, dependências, aprovação, cancelamento, retomada e recuperação de execuções interrompidas.
- **Ferramentas:** `tools/` — 17 ferramentas registradas com schema, validação, permissões, risco e log.
- **Provedores:** `providers/` — motor local + Gemini, Groq e OpenRouter opcionais, com timeout, criptografia de chaves e fallback via roteador. Todos os provedores são elegíveis para qualquer categoria.
- **Persistência:** `database/` — contrato único com adaptadores PostgreSQL/Supabase (`database/postgres.ts`, principal quando `SUPABASE_DB_URL` existe ou `ORVYX_DB=supabase`), `node:sqlite` (local/testes) e Cloudflare D1 (fallback legado). SQLite/D1: migrações 1–4, schema **4**. PostgreSQL/Supabase: migrações 1–6 (`supabase_row_level_security` e `supabase_minimal_table_grants`), schema **6**, arquivos gerados em `supabase/migrations/`. 17 tabelas de dados + `_migrations`.
- **Autenticação:** própria, cookie de sessão HttpOnly/SameSite=Lax/Secure em HTTPS, PBKDF2-SHA256 com 100.000 iterações, código de recuperação de uso único, rate limit no banco, proteção de mesma origem.
- **Publicação:** Freebuff Sites (Cloudflare Workers via OpenNext 1.20.12 + Wrangler 4.148.0 + D1).

## Funcionalidades

| Área | Estado | Observação |
|---|---|---|
| Landing, login, cadastro, recuperação | Concluído | Recuperação por código de uso único, sem e-mail. |
| Dashboard | Concluído | Estatísticas reais e atividade recente. |
| Chat | Concluído | Histórico, anexos, resultados estruturados, cancelamento, seletor com Automático/Local First/Somente local/provedor manual e painel de roteamento. |
| Motor local | Concluído | Matemática, CSV/TSV, JSON, código, documento, memória, projetos, fios; sem simular LLM. |
| Smart Router universal | Concluído (local) | Todos os provedores elegíveis para todas as categorias; Adaptive Routing (padrão), Local First, Single Provider, somente local e seleção manual; pontuação adaptativa com indicadores observados; fallback limitado a 3 tentativas; transparência no chat e na página Provedores; analytics persistido. |
| Contexto compartilhado | Concluído (local) | Histórico, resumo de turnos antigos, memória relevante, orçamento de tokens e redação de segredos antes de envio externo. |
| Nove agentes | Concluído | Execuções reais registradas em `agent_executions`. |
| 17 ferramentas | Concluído | Schema, permissões, aprovação e log. |
| Memória em 3 camadas | Concluído | Busca lexical, dedupe, limites, expiração, persistência em arquivo testada. |
| Fios de Intenção | Concluído | Dependências, aprovação humana, retomada, cancelamento, recuperação. |
| Projetos e arquivos | Concluído | Limites e auditoria. |
| Provedores externos | Concluído (opcional) | AES-256-GCM, teste de conexão, suporte a texto em qualquer categoria; sem chave configurada o modo local continua completo. |
| Configurações | Concluído | Perfil, aparência, provedor padrão, estratégia de roteamento, senha, código de recuperação, exportação, limpeza de memória, exclusão de conta. |
| PWA | Concluído | Manifest, ícones, service worker sem cache de `/api`, página offline. |
| Deploy do Smart Router | Concluído | Código e migração 2 publicados em preview e produção, GitHub atualizado com histórico preservado, smoke 40/40 e E2E real em produção. |
| Conversa aberta sem provedor externo | Limitado por design | Resposta de limitação honesta. |
| Envio de e-mail | Não incluído | Recuperação por código. |
| MFA / login social | Não incluído | Fora do escopo. |

## Verificações reais (2026-12-29 — estabilização e integração Supabase)

- `npm run typecheck`: exit 0. `npm run lint`: 0 erros/0 avisos. `npm test`: **11 arquivos, 91 testes aprovados** com `SUPABASE_DB_URL` (teste live real executado); sem a variável, 90 aprovados + 1 ignorado. `npm run build`: exit 0.
- Conexão real Supabase: `SELECT 1`, `version()` = PostgreSQL 17.12, `current_database()` = `postgres`, TLS verificado com Supabase Root 2021 CA, pool fechado com espera; `ORVYX_DB=supabase` seleciona Supabase PostgreSQL. `pg_stat_ssl` interno do pooler aparece `false` porque o SSL enforcement do dashboard está desligado; cliente→pooler usa TLS verificado.
- Schema real: migrações 1–6 aplicadas e idempotentes; 18 tabelas, 17 FKs, 39 índices; RLS nas 18 tabelas com 16 políticas `orvyx_owner_all` (`auth.uid()::text`); `authenticated` só com SELECT/INSERT/UPDATE/DELETE nas 16 tabelas de usuário; `anon` sem privilégios; `rate_limits` e `_migrations` sem política.
- RLS real (transação revertida): usuário autorizado leu apenas as próprias linhas; update/delete cruzados 0 linhas; insert cruzado bloqueado (`42501`); `anon` bloqueado (`42501`); UUID autenticado desconhecido viu 0 linhas.
- Fluxo real no Supabase: registro, sessão, configurações, conversa, mensagem local `2 ** 10 = 1024`, memória, dashboard, isolamento entre dois usuários, persistência após fechar/reabrir pool; dados de teste removidos (0 sobras).
- Transferência real: schemas temporários no Supabase com migrações 1–6, importação de 9 linhas em lotes de 1, contagens/checksums/FKs OK, FK órfã rejeitada, rollback em duplicidade (0 linhas) e nova tentativa confirmada; schemas temporários removidos. `db:migrate:supabase` dry-run e `--verify-only` no schema público OK.
- Backups: código `backups/orvyx-pre-stabilization-1798516499.tgz` (SHA-256 `20552f521163d05a4f349b93f0f7ab021e5ab7883d7c28da8033d79152562212`); Supabase pré-importação SHA-256 `9f2b180b62ee7c5812ece81c1f52ba0508dcc22f924feb8295b448b7eef79197`; pós-migração SHA-256 `d388b0d0459cb960954e628a44f6a815dcd686ab884f54bbb9a3f607eda05c8b`.
- **Bloqueado:** exportação do D1 remoto (sem `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`); importação real, corte de produção, desativação do D1 e merge do PR #1 não executados.

## Verificações reais (2026-12-28 — histórico: Supabase e prontidão de produção)

- `npm run typecheck`: exit 0. `npm run lint`: 0 erros/0 avisos. `npm test`: **11 arquivos, 90 testes (89 aprovados, 1 ignorado)**; o ignorado é o teste real de conexão Supabase, executado somente quando `SUPABASE_DB_URL` existe. `npm run build`: exit 0.
- PGlite/PostgreSQL 17 em memória: migrações 1→5 preservando dados e modelos; RLS com dois usuários bloqueando leitura, update, delete e insert cruzados; importação SQLite→PostgreSQL com contagens/checksums/FKs; rollback total em duplicidade e em origem inválida; aplicação completa (auth, chat `2 ** 10 = 1024`, memória, projetos, fios, provedores, dashboard e cascata) sobre SQL real.
- Projeto Supabase conectado `hakdzosootiraspbjlfo`: `SUPABASE_LIST_TABLES` e consulta SQL falharam com HTTP 544/timeout; saúde retornou banco/auth/rest/storage `UNHEALTHY` (apenas pooler ativo). Nenhum schema foi aplicado e nenhuma configuração remota foi alterada. Projeto inativo `qwcqnoygvpdfxrlgeszz` não foi tocado.
- Backup de código antes da migração: `backups/orvyx-pre-supabase-1798496803.tgz` (504 KB, 256 itens, `.env.local` excluído, `gzip -t` OK, SHA-256 `167643ec23b28b3a4cd4a2a275ae2a842546286e0e61bad97987ec0d20bec350`).
- GitHub: PR #1 atualizado de `efc2c1b` para `2110a03` por commits aditivos (sem force push); 34 commits, 56 arquivos, +3431/−288, `mergeable: true`; CI `verify` aprovada na execução 52413106536 (tentativa 2); `main` em `b89955c`; workflow e blocos temporários de importação removidos no commit final; árvore remota conferida contra o workspace sem divergências.

## Verificações reais (2026-12-26 — auditoria final independente)

- `npm run typecheck`: exit 0. `npm run lint`: exit 0. `npm test`: **9 arquivos, 79 testes**, todos aprovados. `npm run build`: exit 0.
- Provedores reais: Gemini e OpenRouter com geração 3/3 e latências médias registradas; Groq 3/3 na primeira rodada e HTTP 429 `rate_limit` depois de atingir a cota gratuita diária (persistido como falha temporária, `available: true`). Chave inválida 401 `auth` nos três; modelo inexistente 404 Gemini/Groq e 400 OpenRouter como `not_found`; timeout classificado; saúde recuperada após troca de chave/teste.
- Migração 4 aplicada em preview e produção (`schemaVersion: 4`), com dados preservados; `tests/migration.test.ts` valida upgrade v1 → v4.
- Backup do workspace antes do deploy: `/tmp/orvyx-audit-backup/workspace-before-deploy-1798260839.tgz` (5,4 MB); backup de código desta sincronização em `backups/orvyx-source-backup-2026-12-26-1798266298.tgz` (503 KB, 258 itens, sem `.env.local`).
- Preview `audit-preview-20261226-1` e produção `audit-production-20261226-1`: `/api/health` 200 com D1 e `schemaVersion: 4`; smoke HTTP **40/40**; mesmo `request_hash` nos dois ambientes.
- Integração HTTP real: dois usuários, auto routing, seleção manual, fallback Groq 429 → OpenRouter, bloqueio após auth inválida, motor local sem chaves, persistência de 10 mensagens sem duplicatas, isolamento entre contas e chaves AES-GCM `v1.*` sem vazamento.

## Verificações reais (2026-12-25 — estabilização)

- `npm run typecheck`: exit 0. `npx eslint .`: 0 erros/0 avisos. `npm test`: 9 arquivos, **69 testes** aprovados. `npm run build`: exit 0.
- Smoke local (schema 2): **40/40**.
- Groq real: requisição real de sucesso via API local e via preview (17/17 verificações no E2E), com falha controlada 404 e fallback local, sem vazamento de segredo.
- Backup local: 304 KB, `integrity_check = ok`, 0 violações de FK, contagens idênticas em 14 tabelas. Restauração isolada: login, projetos, conversas, memórias e cálculo local conferidos.
- Revisão visual em navegador (360/390/430/768/1440): overflow do dashboard corrigido; demais telas sem overflow; identidade preservada.
- Preview `preview-20261225-finalclean-4`: `/api/health` 200 com D1 e schema 2; smoke **40/40**; overlay temporário 404.
- Produção: permanece `prod-20261224-routingfix-2` (não republicada; aguarda backup D1 remoto).

## Verificações reais (2026-12-24)

- `npm run typecheck`: exit 0.
- `npx eslint .`: **0 erros, 0 avisos** (16 avisos corrigidos sem alterar comportamento).
- `npm test`: 8 arquivos, **67 testes**, 67 aprovados (~5 s). Inclui `tests/intelligence.test.ts` (21 testes, com pontuação local x externo e rede de segurança de fallback), `tests/migration.test.ts` (upgrade v1→v2 com preservação de dados e cascata) e `tests/core.test.ts` (potência `**`).
- `npm run build`: exit 0 (rota `/api/routing` incluída).
- Teste de fumaça HTTP local (`next start` + SQLite, schema 2): **40/40** verificações aprovadas, incluindo `routing` no chat, `GET /api/routing`, persistência do histórico com metadados, estratégia salva/recarregada e Local First.
- Migração 2 aplicada de forma lazy no SQLite local/testes; backup local validado com `npm run db:backup` (VACUUM INTO); teste automatizado de upgrade v1→v2 preservou usuário, configurações, conversa, mensagem, provedor e memória existentes.
- Revisão visual real em navegador (proxy de preview, viewport móvel ~390–630 px e desktop 1440 px): registro, chat (vazio, resposta local, painel de roteamento, limitação, persistência), provedores (mobile e desktop) e configurações; sem overflow horizontal; identidade premium preservada.
- Teste real com Groq via API local: chave inválida retornou HTTP 401; erro exibido sem vazar a chave, fallback automático para o motor local e métricas/decisions registraram a falha.
- Preview: `/api/health` com `schemaVersion: 2`; conta/conversa/bio criadas no schema 1 preservadas; `routingStrategy` salvo/recarregado; `2 ** 10 = 1024`; smoke **40/40**.
- Produção: `/api/health` com `schemaVersion: 2`; smoke **40/40**; E2E real com conta nova, motor local, Groq com chave inválida (401), fallback local honesto com status `completed_with_limitations`, estratégia persistida, histórico persistido com roteamento e métricas de falha registradas; nenhum segredo vazou nas respostas.

Verificações da entrega anterior (2026-12-22, versão sem Smart Router): 45/45 testes, 33/33 smoke HTTP em local, `wrangler dev` com D1, preview e produção; CI GitHub aprovada.

## Decisões importantes

- Next.js fixado em **16.4.6** (sem `^`): Next 16.5 com OpenNext 1.20.x falha no Worker com `ReferenceError: e is not defined` em `load-manifest.external.js`.
- PBKDF2 em **100.000 iterações**: a Cloudflare rejeita valores acima disso em produção; `wrangler dev` local não aplica o limite. Coberto por teste.
- Motor local é determinístico e declara limitações; não simula LLM.
- Chaves externas são criptografadas com AES-256-GCM usando `ORVYX_ENCRYPTION_KEY`.
- Em produção, D1 é detectado pelo binding `DB`; SQLite é usado somente local/testes.
- Operações sensíveis em fios (`project.create`, `project.archive`, `memory.delete`) exigem aprovação humana explícita.
- Recuperação de senha usa código de recuperação de uso único porque não há serviço de e-mail.
- Smart Router: afinidade declarada nunca bloqueia categoria; só capacidade técnica real, disponibilidade, janela de contexto e histórico observado afetam a ordem.
- Indicadores observados começam neutros (0,5); custo estimado usa tabela de referência aproximada e retorna "não disponível" para modelo desconhecido.
- Estratégia padrão: Adaptive Routing. Single Provider é acionado por seleção manual ou provedor padrão externo preferencial; Local First tenta o motor local primeiro.
- Fallback é limitado a 3 tentativas (um candidato por provedor), sem execução paralela.
- Contexto externo inclui histórico recente, resumo, memórias relevantes quando `memoryEnabled` está ativo e redige segredos evidentes; o motor local recebe os dados originais.
- Migração 2 é aditiva e não altera dados existentes.

## Configurações e segredos

- `.env.example` documenta as variáveis. Nenhum segredo é comitado.
- `ORVYX_ENCRYPTION_KEY` está configurado nos segredos de preview e produção do Freebuff Sites. O arquivo local usado na configuração foi removido.
- `SUPABASE_DB_URL` e `ORVYX_DB=supabase` estão configurados nos segredos de servidor do Freebuff (valores nunca impressos nem comitados). `docs/SUPABASE_SETUP.md` documenta conexão, migrações, RLS, backup, restauração, transferência, rollback, deploy e monitoramento.
- `ORVYX_BOOTSTRAP_ADMIN_EMAIL` não está definido em produção.

## Repositório e publicação

- Sincronização 2026-12-26: branch `sync/validated-workspace-2026-12-26` criada a partir da `main` remota (`b89955c`) pela integração GitHub, com os 21 arquivos divergentes validados e a documentação corrigida; histórico remoto preservado; Pull Request para `main` aguardando revisão/autorização humana.
- Repositório: https://github.com/Isaacson991-hub/orvyx — branch `main`; histórico remoto preservado (feature em `079724a`, seguido de commit de correção de pontuação/fallback e documentação). Árvore remota conferida contra o workspace (52/52 blobs idênticos no envio inicial).
- Produção: https://orvyx-b20gfr.freebuff.site — `published: true`, Smart Router e migração 2 ativos (schema 2), smoke 40/40 e E2E aprovados em 2026-12-24.
- Preview: https://orvyx-b20gfr-preview.freebuff.site — `published: true`, schema 2, smoke 40/40, dados pré-migração preservados.
- Contas de teste do teste de fumaça existem nos bancos de preview e produção (e-mails únicos `smoke-a-*`/`smoke-b-*`), isoladas entre si e sem privilégios administrativos.

## Problemas conhecidos / observações

- **Supabase remoto (2026-12-29):** conexão real, schema 6, RLS e privilégios mínimos validados; `SUPABASE_DB_URL` e `ORVYX_DB=supabase` configurados no servidor. O schema público está sem dados de aplicação; a importação real dos dados do D1 e o corte de produção estão bloqueados pela ausência de credenciais Cloudflare para exportar o D1 remoto e por autorização explícita. O D1 de produção permanece intacto e é o fallback; nenhuma configuração de produção foi alterada.
- **Supabase Auth:** não substituído; hashes PBKDF2 existentes não são importáveis diretamente. Autenticação própria, sessões, proteção de rotas e RLS PostgreSQL permanecem ativos e testados; os usuários próprios não têm identidade automática em `auth.users` e a RLS falha fechada para JWT Supabase comum (defesa em profundidade). Uma futura migração para Supabase Auth exige plano de reset/convivência aprovado.

- `freebuff-sites-build/` e `freebuff.wrangler.jsonc` são gerados pelo Freebuff Sites e ignorados pelo Git. `freebuff.open-next.config.ts` e `AGENTS.md` também são gerados e ignorados.
- O build do Worker pode ser encerrado por memória (código 137) se houver servidores locais ativos; encerre-os antes de `prepare_next`.
- `node_modules` não sobrevive a checkpoints; reinstale com `npm ci`.
- O `wrangler dev` local não reproduz o limite de PBKDF2 nem o bug do Next 16.5; valide sempre no preview/produção.
- A UI nova do Smart Router foi revisada visualmente em navegador (móvel e desktop) nesta sessão; ver `docs/CONTINUITY.md`.
- Em 2026-12-25 a chave Groq do projeto foi validada com resposta real de sucesso usando `openai/gpt-oss-120b` (o padrão anterior retornava HTTP 404). Gemini e OpenRouter seguem sem credencial; caminho de sucesso coberto por mocks.
- Backup/exportação do D1 remoto não foi executado pela ausência de credenciais Cloudflare/wrangler no workspace; backup local e restauração isolada foram comprovados e o procedimento está em `docs/BACKUP.md`. O deploy de produção de novas versões ficou pendente desse critério; produção segue em `prod-20261224-routingfix-2`.
- Contas técnicas antigas em preview/produção não puderam ser enumeradas nem limpas sem acesso ao D1; conhecidas: `pre-migration-20261224@example.com` (preview), `e2e-prod-20261224@example.com`, `e2e-prod-final-20261224@example.com` e contas `smoke-a-*`/`smoke-b-*`. Sem privilégios administrativos.
- A avaliação de qualidade usa sinais determinísticos (formato, repetição, evidência numérica, recusa/erro), não um juiz semântico externo.
- Custo estimado e janela de contexto são estimativas de referência; modelos desconhecidos usam valores conservadores ou "não disponível".
