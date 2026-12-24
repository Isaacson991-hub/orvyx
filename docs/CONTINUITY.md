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
- `npm test`: **8 arquivos, 65 testes**, todos aprovados (19 em `tests/intelligence.test.ts`, 1 em `tests/migration.test.ts`, `tests/core.test.ts` com `**`).
- `npm run build`: exit 0 (Next 16.4.6; rota `/api/routing`).
- `next start` + SQLite local, schema 2, `smoke-http.mjs`: **40/40** verificações aprovadas; `/api/health` com `schemaVersion: 2`.
- Backup local: `npm run db:backup -- --out /tmp/orvyx-backup-test.db` criado (296 KB) via `VACUUM INTO`.
- Revisão visual real: registro, chat (vazio, resposta local, painel de roteamento, limitação, histórico persistido), provedores e configurações em móvel (~390–630 px) e provedores em desktop 1440 px; sem overflow horizontal; identidade preservada.
- Teste real Groq: chave inválida HTTP 401, erro exibido sem segredo, fallback local e métricas registradas.
- Preview antigo (schema 1): conta `pre-migration-20261224@example.com`, conversa com 2 mensagens e bio criadas antes do deploy para verificar preservação de dados.
- Publicação e validação remota: resultado final registrado abaixo.
