# ORVYX — DEVELOPMENT_LOG

## 2026-12-21 (UTC) — Sessão 1

- 06:33 — Workspace vazio verificado (Node 24.22.1, npm 11.19.1, git 2.43). Nenhum projeto anterior consultado.
- 06:37 — Repositório GitHub `Isaacson991-hub/orvyx` criado via integração (público, branch padrão `main`, vazio). Site `orvyx` criado no Freebuff Sites (ID `9f65b92f-102b-4d86-bcbc-49e07518df73`).
- 06:47 — Base manual criada (package.json, tsconfig, next.config, Tailwind/PostCSS, ESLint, Vitest, .gitignore, .env.example); `create-next-app` não conseguiu escrever na pasta.
- 06:50 — Dependências instaladas: next 16.5.3, react 19.3.1, typescript 6.0.3, tailwindcss 4.3.5, vitest 5.1.2, sharp, tsx, lucide-react, fontes Manrope e JetBrains Mono.
- 06:54–07:00 — Camada de dados: migração v1 (16 tabelas de dados + `_migrations`), adaptadores SQLite (`node:sqlite`) e D1.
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
- 1ª execução do workflow falhou no push porque o `GITHUB_TOKEN` não pode criar `.github/workflows/ci.yml`; o arquivo foi regerado sem `.github/workflows/` e o `ci.yml` foi enviado pela integração.
- 2ª execução passou: commits `e7aae750` (Import ORVYX source code) e `f51f3ff2` (remoção do workflow temporário). Commit `71583f68` adicionou `.github/workflows/ci.yml`.
- Verificação remota: árvore `main` sem truncamento, 161 blobs, mesmo conjunto de caminhos e mesmos SHAs de blob do commit local; nenhum segredo ou artefato gerado.
- CI do GitHub Actions (`50982921376`): `completed success` (npm ci, typecheck, lint, test, build).
- Rota temporária de sincronização removida do workspace e do preview (deploy 07); `/api/sync-source` retorna 404. Produção não foi alterada por esse fluxo.

### Pendências e observações

- Envio ao GitHub concluído e verificado; CI aprovada.
- Limitações por design: sem e-mail, sem MFA/login social, sem geração livre de texto no motor local.
- Contas de teste do teste de fumaça permanecem nos bancos de preview/produção, isoladas e sem privilégios administrativos.
