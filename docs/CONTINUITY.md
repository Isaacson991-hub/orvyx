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
