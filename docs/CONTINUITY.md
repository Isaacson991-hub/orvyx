# Continuidade do desenvolvimento

Quatro arquivos na raiz mantêm o contexto entre sessões:

| Arquivo | Conteúdo |
|---|---|
| `DEVELOPMENT_STATE.md` | Estado atual: arquitetura, funcionalidades implementadas, verificações, deploy e pendências. |
| `DEVELOPMENT_LOG.md` | Registro cronológico de decisões, problemas encontrados e correções. |
| `DEVELOPMENT_ROADMAP.md` | Fases do projeto, concluídas e futuras, com critérios. |
| `NEXT_ACTION.md` | Próxima ação concreta, comandos e critérios de conclusão. |

## Como retomar

1. Leia `DEVELOPMENT_STATE.md` e `NEXT_ACTION.md`.
2. Rode `npm ci` se `node_modules` não existir (checkpoints não preservam dependências).
3. Rode `npm run typecheck`, `npm test` e `npm run build` para confirmar a base.
4. Siga a próxima ação descrita.

## Regras que não devem ser quebradas

- **Independência:** nada de código, banco ou configuração de projetos anteriores (EIDRA). Todo o código foi escrito do zero.
- **Sem simulação de LLM:** o motor local é determinístico e declara limitações. Provedores externos são opcionais e identificados.
- **Nenhuma etapa conclui sem prova:** Fios de Intenção só marcam etapa como concluída com resultado de agente não vazio; aprovação humana é obrigatória para `project.create`, `project.archive` e `memory.delete`.
- **Versões de produção:** Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 em 100.000 iterações. Alterações exigem novo teste no runtime Workers publicado.
- **Sem segredos no repositório:** `.env`, `.secrets/`, `data/`, `freebuff-sites-build/` e `freebuff.wrangler.jsonc` são ignorados.
- **Publicação só com confirmação:** `sites inspect` com `published: true` e teste de fumaça na URL pública.

## Estado do deploy

- Produção: https://orvyx-b20gfr.freebuff.site (versão 1 na última verificação de 2026-12-22; atualização com Smart Router feita nesta sessão — resultado final abaixo).
- Preview: https://orvyx-b20gfr-preview.freebuff.site (atualizado nesta sessão — resultado final abaixo).
- Repositório: https://github.com/Isaacson991-hub/orvyx — branch `main`; histórico remoto preservado (`c06bfb39…` = árvore do commit local `cd85d63` antes das alterações). Alterações enviadas nesta sessão via integração GitHub; commit final registrado abaixo.
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`
- **Migração 2:** validada localmente em banco v1 com preservação de dados; aplicação no D1 de preview/produção feita no primeiro acesso após o deploy (aditiva).

## Registro de verificação (2026-12-22 — versão 1)

- `npm run typecheck`: exit 0.
- `npx eslint .`: 0 erros, 17 avisos.
- `npm test`: 6 arquivos, 45 testes, todos aprovados.
- `npm run build`: exit 0.
- Scripts `db:migrate`, `admin:create` e `db:backup`: executados com sucesso em banco temporário.
- `wrangler dev` (D1 local + segredo): 33/33 verificações do teste de fumaça.
- Preview público: `/api/health` 200 (D1, schema 1); 33/33 verificações.
- Produção pública: `/api/health` 200 (D1, schema 1); landing/login 200; 33/33 verificações; `published: true`; D1 `DB` e `ORVYX_ENCRYPTION_KEY` presentes.
- Repositório remoto: árvore `main` sem truncamento, 161 blobs com caminhos e SHAs idênticos ao commit local; CI do GitHub Actions aprovada.

## Registro de verificação (2026-12-24 — Smart Router, local e auditoria)

- `npm run typecheck`: exit 0.
- `npx eslint .`: **0 erros, 0 avisos** (16 avisos corrigidos).
- `npm test`: **8 arquivos, 67 testes**, todos aprovados (21 em `tests/intelligence.test.ts`, 1 em `tests/migration.test.ts`, `tests/core.test.ts` com `**`).
- `npm run build`: exit 0 (Next 16.4.6; rota `/api/routing`).
- `next start` + SQLite local, schema 2, `smoke-http.mjs`: **40/40** verificações aprovadas; `/api/health` com `schemaVersion: 2`.
- Backup local: `npm run db:backup -- --out /tmp/orvyx-backup-test.db` criado (296 KB) via `VACUUM INTO`.
- Revisão visual real: registro, chat (vazio, resposta local, painel de roteamento, limitação, histórico persistido), provedores e configurações em móvel (~390–630 px) e provedores em desktop 1440 px; sem overflow horizontal; identidade preservada.
- Teste real Groq: chave inválida HTTP 401, erro exibido sem segredo, fallback local e métricas registradas.
- Preview antigo (schema 1): conta `pre-migration-20261224@example.com`, conversa com 2 mensagens e bio criadas antes do deploy para verificar preservação de dados.
- Publicação e validação remota: resultado final registrado abaixo.

## Registro final de publicação (2026-12-24)

- **GitHub:** https://github.com/Isaacson991-hub/orvyx — branch `main`; histórico anterior preservado (`f5a2693`); feature `079724a` (52 arquivos enviados e conferidos blob a blob, workflow temporário removido); commit posterior com correção de pontuação/fallback, testes e documentação final. Nenhum segredo, screenshot, `data/` ou build no remoto.
- **Preview:** https://orvyx-b20gfr-preview.freebuff.site — `published: true`; `/api/health` 200 com D1 e `schemaVersion: 2`; conta/conversa/bio criadas no schema 1 preservadas; `routingStrategy` salvo/recarregado; `2 ** 10 = 1024`; smoke **40/40**; fallback Groq 401 → local honesto validado.
- **Produção:** https://orvyx-b20gfr.freebuff.site — `published: true` (deploy `prod-20261224-routingfix-2`, 2026-12-24T15:49:13Z); `/api/health` 200 com D1 e `schemaVersion: 2`; bindings D1 `DB`, R2 e segredo `ORVYX_ENCRYPTION_KEY`; smoke **40/40**.
- **E2E real em produção (conta nova):** cadastro 201; provedor Groq salvo com chave inválida sem vazamento em respostas; texto livre sem histórico → Groq primeiro (0.695) falha 401 → local inadequado como fallback final (`provider: local`, `intent: limitation`, `status: completed_with_limitations`, aviso de fallback); matemática `2 ** 10 = 1024` local (`completed`, 1 tentativa); texto livre após sucesso local em matemática continua tentando Groq primeiro, sem o histórico de matemática favorecer o local; Local First salva/recarrega/restaura `adaptive`; histórico com 2 mensagens e metadados de roteamento persistido; `/api/routing` com 4 decisões, Groq 2 tentativas/2 falhas/erro 401, local 4 tentativas/2 sucessos/2 limitações; nenhuma chave vazou.
- **Correção final:** pontuação do motor local separada por compatibilidade real (histórico de matemática não o coloca acima de provedor externo em texto livre; limitações não geram cooldown do local) e rede de segurança de fallback prefere a limitação local ao erro bruto externo. Coberta por 2 testes novos (total **67 testes/8 arquivos**), typecheck, ESLint 0/0, build e smoke local 40/40.
- **Migração 2 no D1:** aplicada automaticamente no primeiro acesso pós-deploy em preview e produção; validada com dados pré-migração preservados no preview e teste automatizado v1→v2. Backup/exportação direta do D1 remoto não foi possível sem credenciais Cloudflare/wrangler; backup local validado e migração é aditiva/não destrutiva.
- **Pendências:** exportar backup do D1 remoto antes de migrações futuras (requer credencial Cloudflare); testar resposta bem-sucedida com chave externa válida (chave Groq disponível retorna 401; caminho de sucesso coberto por mocks). Revisão visual foi feita no build de produção local (`next start`); preview/produção foram validados por HTTP/smoke/E2E, sem novas capturas visuais após o deploy.

## Registro de estabilização (2026-12-25)

### Estado inicial

- Branch `freebuff/0c23f4ac38a4d1600cb6ba0e`, HEAD local `9547f79`, workspace limpo. Remoto `main` `73e67a9` (178 arquivos idênticos ao workspace). Produção `prod-20261224-routingfix-2`, preview `preview-20261224-finalclean-5`, ambos `schemaVersion: 2`.
- `wrangler whoami` → não autenticado; sem credencial Cloudflare no workspace. `GROQ_API_KEY` presente e válida para autenticação.

### Auditoria e correções

- Smart Router: 12 módulos de `intelligence/` e fluxos de chat/providers revistos; nenhum defeito novo encontrado nos cenários cobertos (adaptive, local_first, single/manual, pontuação, histórico, cooldown, indisponibilidade, timeout, HTTP, fallback, limitações, tentativas, métricas, loop limitado, sem chaves, todos os externos falhando). Nenhuma alteração de roteamento sem defeito reproduzido.
- Segurança: todas as rotas privadas com `requireUser`; todas as mutações com `assertSameOrigin`; consultas com `user_id`; segredos criptografados com AES-256-GCM e nunca devolvidos; `npm audit --omit=dev` = 0 vulnerabilidades; nenhuma dependência nova.
- **Groq:** o modelo padrão `llama-3.3-70b-versatile` retornava HTTP 404 `model_not_found` com a chave válida. `providers/service.ts` passou a usar `openai/gpt-oss-120b` (HTTP 200 real confirmado).
- **Chat:** falha inesperada do motor deixava mensagem do usuário órfã; `core/chat.ts` agora remove a mensagem recém-gravada e propaga o erro. Novo teste `tests/chat-orphan.test.ts`.
- **Dashboard:** overflow horizontal em 360–430 px (449 px de largura mínima). `components/dashboard-view.tsx` recebeu `min-w-0` nas colunas do grid; medido de novo em 360/390/430/768/1440 sem overflow.
- `.github/workflows/ci.yml` aceita `workflow_dispatch`. Criado `docs/BACKUP.md`.

### Verificações reais

- `npm run typecheck`: exit 0. `npx eslint .`: 0 erros/0 avisos. `npm test`: **9 arquivos, 69 testes**, todos aprovados. `npm run build`: exit 0.
- Smoke local (`next start` + SQLite schema 2): **40/40**.
- **Groq real (chave do projeto, valor nunca exibido):** E2E local e no preview com conta temporária excluída ao final: 17/17 verificações — teste de conexão ok, resposta real via `openai/gpt-oss-120b` (364–373 tokens), métricas de sucesso, histórico persistido com `routing.selectedProvider = groq`; falha controlada (modelo inexistente, HTTP 404) → local `completed_with_limitations`, erro sanitizado sem chave; Local First escala para Groq; nenhum segredo vazou.
- **Backup local:** `npm run db:backup` gerou arquivo de 304 KB; `PRAGMA integrity_check = ok`; 0 violações de FK; contagens idênticas à origem em 14 tabelas (2 usuários, 4 conversas, 8 mensagens, 1 projeto, 6 memórias, 4 métricas, 4 decisões, 12 execuções, 26 auditorias).
- **Restauração isolada:** cópia do backup aberta em outra porta; `/api/health` schema 2; login 200; 4 conversas, 1 projeto, 6 memórias (iguais à origem antes de nova escrita); cálculo `2 ** 10 = 1024` ok. Nenhuma restauração sobre produção.
- **Revisão visual (navegador real):** larguras 360/390/430/768/1440 em dashboard, chat, provedores, configurações, fios, projetos, memória, agentes, detalhe de projeto e de fio; estados vazio, resposta local, painel de roteamento, limitação, erro de login e persistência após recarregar. Identidade preservada; overflow do dashboard corrigido. Páginas públicas do preview (/, /login, /register, /forgot) verificadas em 390/768/1440 sem overflow.
- **Preview:** deploys `preview-20261225-stabilize-1`, `preview-20261225-sync-3` (overlay temporário) e `preview-20261225-finalclean-4`; `/api/health` 200 com D1 e `schemaVersion: 2`; smoke **40/40**; E2E Groq real 17/17; overlay temporário retorna 404.
- **GitHub:** commits `60294f8`, `e788584`, `38089ff`, `7527c2f` (código, correções e docs técnicas) e commit de documentação desta sessão; árvore remota conferida contra o workspace: 180 arquivos, 0 divergências; workflow temporário removido; apenas `.github/workflows/ci.yml`. CI do commit final via `workflow_dispatch`: aprovada.

### Produção e pendências

- **Produção NÃO foi republicada nesta sessão.** Permanece no deploy `prod-20261224-routingfix-2` (schema 2, smoke 40/40 da sessão anterior). Motivo: o critério de backup remoto do D1 não pôde ser comprovado (sem credencial Cloudflare/wrangler). O código novo está validado no preview; aguarda exportação/restauração do D1 e autorização para deploy.
- **Pendência 1:** exportar backup do D1 de produção e preview e testar restauração isolada (`docs/BACKUP.md`). Requer token Cloudflare com leitura/exportação de D1 ou uso do painel Cloudflare.
- **Pendência 2:** contas técnicas de testes anteriores em preview/produção não puderam ser enumeradas nem removidas sem acesso direto ao D1; contas conhecidas: `pre-migration-20261224@example.com` (preview); `e2e-prod-20261224@example.com`, `e2e-prod-final-20261224@example.com` e contas `smoke-a-*`/`smoke-b-*`. Nenhuma tem privilégio administrativo. A conta criada nesta sessão no preview foi excluída.
- **Pendência 3:** Gemini e OpenRouter não têm credenciais disponíveis; caminho de sucesso coberto por mocks e falha tratada. Groq foi validado com resposta real de sucesso.
- **Pendência 4:** o modelo `llama-3.3-70b-versatile` pode continuar salvo em provedores criados antes desta correção; o usuário pode trocar o modelo na tela Provedores (`openai/gpt-oss-120b` é o novo padrão).

## Registro de auditoria final e sincronização (2026-12-26)

- **Auditoria:** 6 falhas reais corrigidas em `providers/external.ts`, `providers/service.ts`, `components/status.ts` e `core/local-engine.ts`; testes ampliados em `tests/providers.test.ts`, `tests/core.test.ts`, `tests/intelligence.test.ts` e `tests/migration.test.ts`.
- **Correções:** orçamento mínimo de 256 tokens no teste de conexão dos três provedores; prefixo `models/` do Gemini normalizado também no chat; desembrulho de `analysis` do CRÍTICO no motor local; motor local sempre disponível; status `error` para erro de configuração bloqueando seleção automática; validação de `isDefault` antes da gravação.
- **Verificações:** typecheck 0, lint 0, `npm test` 9 arquivos / **79 testes**, build 0. Testes reais de Gemini, Groq e OpenRouter (sucesso, chave inválida 401, modelo inexistente, timeout, cota 429); integração HTTP com dois usuários, fallback real e isolamento.
- **Backup:** workspace pré-deploy em `/tmp/orvyx-audit-backup/workspace-before-deploy-1798260839.tgz` (5,4 MB); backup de código desta sincronização em `backups/orvyx-source-backup-2026-12-26-1798266298.tgz` (503 KB, 258 itens, `.env.local` excluído, SHA-256 `d8296c9946ef00dd29230274c9ec1b1037ca174d9be3cb3ef839428c5ccddfb1`).
- **Publicação:** preview `audit-preview-20261226-1` e produção `audit-production-20261226-1`, ambos com `/api/health` 200, D1, `schemaVersion: 4` e smoke **40/40**; mesmo `request_hash`. Deploy de produção só de código, com schema 4 já aplicado, backup do workspace e preview validado. Exportação do D1 remoto continua pendente (`docs/BACKUP.md`).
- **GitHub:** `main` remota em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; 21 arquivos rastreados divergentes, nenhum adicionado/removido. Branch `sync/validated-workspace-2026-12-26` criada a partir da `main` pela integração GitHub, com commits em lotes, os 21 arquivos validados e a documentação corrigida; Pull Request para `main` aguardando revisão e autorização humana. Nenhum segredo foi enviado.
- **Documentação:** README, `docs/ARCHITECTURE.md`, `docs/INTELLIGENCE.md`, `docs/LOCAL_ENGINE.md`, `docs/API.md`, `docs/INSTALL.md`, `docs/DEPLOY.md`, `docs/BACKUP.md`, `NEXT_ACTION.md`, `DEVELOPMENT_STATE.md`, `DEVELOPMENT_LOG.md` e `DEVELOPMENT_ROADMAP.md` atualizados com 79 testes/9 arquivos, schema 4, fallback de 3 tentativas e modelos padrão atuais.

## Registro de finalização mestre e Supabase (2026-12-28)

- **GitHub auditado:** `main` em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; branch `sync/validated-workspace-2026-12-26` em `efc2c1b47420effc2a7baab248a88a667ee6b538`; PR #1 aberto, `mergeable: true`, `mergeable_state: clean`, 32 arquivos alterados, 16 commits; CI do head `efc2c1b` aprovada (`verify`, execução 51913555044). Histórico não foi reescrito; nenhum force push; merge não realizado. Após a implementação, o PR #1 recebeu novos commits aditivos até `2110a03` (34 commits, 56 arquivos, +3431/−288), com workflow e blocos temporários removidos no commit final e árvore remota conferida contra o workspace; CI `verify` aprovada na execução 52413106536 (tentativa 2, após aprovação de execução `action_required`).
- **Supabase auditado:** projeto conectado `hakdzosootiraspbjlfo` (região us-west-2, Postgres 17) com banco, auth, rest, storage e pg_bouncer `UNHEALTHY` (HTTP 544/timeout); somente pooler saudável. Projeto `qwcqnoygvpdfxrlgeszz` inativo e não tocado. `SUPABASE_DB_URL` não existe no ambiente. Nenhuma alteração remota foi feita.
- **Implementação:** adaptador PostgreSQL (`database/postgres.ts`), migrações 1–5 (`database/postgres-migrations.ts` + `supabase/migrations/`), RLS e políticas `auth.uid()`, camada de exportação/importação/checksums (`database/transfer.ts`), scripts `db:export:d1`, `db:migrate:supabase`, `db:backup:supabase`, `db:supabase:sql`, ajustes em `database/index.ts`, `database/types.ts`, `core/chat.ts`, `lib/api.ts`, `.env.example` e `package.json`.
- **Testes:** 11 arquivos, 90 testes (89 aprovados, 1 ignorado). Novos: `tests/supabase.test.ts` (10, 1 ignorado) e `tests/postgres-app.test.ts` (1) com PGlite PostgreSQL real: migrações, RLS/isolamento, SQL da aplicação, transferência, integridade e rollback. Typecheck, lint (0 avisos) e build aprovados.
- **Backup:** `backups/orvyx-pre-supabase-1798496803.tgz` (504 KB, 256 itens, `.env.local` excluído, SHA-256 `167643ec23b28b3a4cd4a2a275ae2a842546286e0e61bad97987ec0d20bec350`).
- **Pendências:** (1) autorizar ou não o merge do PR #1; (2) restaurar a saúde do projeto Supabase ou indicar outro projeto, salvar `SUPABASE_DB_URL` como segredo de servidor e autorizar a migração D1 → Supabase em ambiente de teste; (3) só depois validar produção, trocar o motor e desativar o D1 com autorização explícita; (4) exportar o D1 remoto via token Cloudflare ou suporte Freebuff Sites.

## Registro de estabilização e integração Supabase real (2026-12-29)

- **Conexão real:** `SUPABASE_DB_URL` e `ORVYX_DB=supabase` estão disponíveis no servidor (valores nunca impressos). Projeto `hakdzosootiraspbjlfo` saudável; PostgreSQL 17.12 via pooler `aws-1-us-west-2.pooler.supabase.com:5432`; handshake TLS com a raiz pública Supabase Root 2021 CA (fingerprint SHA-256 `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`); consultas de 7–8 ms; pool encerrado aguardando `pool.end()`.
- **Correções reais:** (1) `pg` rejeitava o certificado privado do pooler (`SELF_SIGNED_CERT_IN_CHAIN`); o adaptador e os scripts agora usam a CA pública Supabase Root 2021 por padrão, com `ssl` explícito e remoção de `sslmode` da URL; (2) `auth.uid()` real retorna `uuid` e os IDs ORVYX são `TEXT`, então as políticas passaram a usar `auth.uid()::text`; (3) privilégios padrão do Supabase davam TRUNCATE/REFERENCES/TRIGGER a `authenticated` — migração 6 reduz para SELECT/INSERT/UPDATE/DELETE e zera `anon`; (4) `close()` do adaptador agora aguarda `pool.end()`; (5) `ORVYX_DB=d1` explícito falha com `D1_UNAVAILABLE` fora do runtime Cloudflare em vez de cair silenciosamente para SQLite; (6) URL inválida retorna `DATABASE_CONFIG_INVALID`.
- **Migrações aplicadas:** 1–6 no projeto real (`_migrations` com 6 linhas); 18 tabelas, 17 FKs, 39 índices, 18 tabelas com RLS, 16 políticas, `authenticated` só DML, `anon` sem privilégios. Segunda execução de `npm run db:migrate` sem alterações. Backups lógicos pré/pós gerados.
- **Testes reais:** RLS no Supabase real (transação revertida) aprovada; fluxo de domínio completo no schema real (registro, sessão, settings, chat local `2 ** 10 = 1024`, memória, dashboard, isolamento entre dois usuários, persistência após fechar/reabrir pool e limpeza total) aprovado; importação/checksum/FK/rollback em schemas temporários reais aprovados e removidos; `npm run db:migrate:supabase` dry-run e `--verify-only` aprovados; teste Vitest live do Supabase aprovado.
- **Backups:** código `backups/orvyx-pre-stabilization-1798516499.tgz` (SHA-256 `20552f521163d05a4f349b93f0f7ab021e5ab7883d7c28da8033d79152562212`); Supabase pré-importação SHA-256 `9f2b180b62ee7c5812ece81c1f52ba0508dcc22f924feb8295b448b7eef79197`; pós-migração SHA-256 `d388b0d0459cb960954e628a44f6a815dcd686ab884f54bbb9a3f607eda05c8b`.
- **Documentação/CI:** criado `docs/SUPABASE_SETUP.md`; atualizados README, ARCHITECTURE, API, BACKUP, DEPLOY, INSTALL, SECURITY, DEVELOPMENT_STATE, DEVELOPMENT_LOG, DEVELOPMENT_ROADMAP e NEXT_ACTION. CI ganhou passo condicional (fora de PR) para o teste real quando o segredo `SUPABASE_DB_URL` existir no GitHub; sem segredo, o teste live é ignorado. Sem migração automática de produção, sem merge automático, sem credencial em artefato.
- **Bloqueios e limites:** exportação do D1 remoto sem credenciais Cloudflare; importação real, corte de produção, desativação do D1 e merge do PR #1 não executados (aguardam dados/autorização). `main` em `b89955c` e D1 de produção intactos.
