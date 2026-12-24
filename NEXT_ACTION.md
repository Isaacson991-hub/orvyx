# ORVYX — NEXT_ACTION

## Última tarefa concluída

Auditoria e finalização do Universal Intelligence & Smart Routing Engine (2026-12-24): 12 módulos auditados, 16 avisos do ESLint zerados, revisão visual em navegador (móvel e desktop), correção do scroll do chat vazio, suporte a `**`, 67 testes em 8 arquivos, smoke local 40/40, migração 2 testada em banco v1 com preservação de dados, backup local validado.

Verificado localmente: `npm run typecheck` (exit 0), `npx eslint .` (0 erros, 0 avisos), `npm test` (8 arquivos, 67/67), `npm run build` (exit 0) e `smoke-http.mjs` em `next start` + SQLite schema 2 (40/40).

## Tarefa concluída em 2026-12-24

GitHub sincronizado preservando histórico, preview e produção publicados com schema 2, smoke 40/40 em ambos e E2E real em produção (motor local, Groq 401 com fallback local honesto, estratégia persistida, histórico e métricas). Correção final de pontuação/fallback foi encontrada no E2E de produção e revalidada.

## Pendências conhecidas (não bloqueiam o uso)

- Backup/exportação do D1 remoto antes de migrações futuras (sem credenciais Cloudflare/wrangler na sessão; migração 2 é aditiva e validada).
- Teste de resposta bem-sucedida com credencial externa real válida (a chave Groq disponível retorna 401).

Consulte `docs/CONTINUITY.md` para URLs, commits e resultados reais.

## Contexto necessário

- Produção: https://orvyx-b20gfr.freebuff.site. Preview: https://orvyx-b20gfr-preview.freebuff.site.
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`.
- Repositório: `Isaacson991-hub/orvyx` (público, branch `main`).
- Versões críticas: Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 com 100.000 iterações.
- Segredos ficam no Freebuff Sites; nenhum valor de segredo deve ser escrito em arquivo, comando ou resposta.
- Migração 2 é aplicada de forma lazy por `ensureMigrated()`; em D1 será aplicada no primeiro acesso após o deploy.
- `smoke-http.mjs` precisa de `ORVYX_ENCRYPTION_KEY` no servidor local para salvar chave de provedor.

## Critérios de conclusão

- [x] `npm run typecheck`, `npx eslint .` (0 erros, 0 avisos), `npm test` (67/67), `npm run build` e smoke local 40/40 aprovados.
- [x] Modo local funciona sem chaves de API e sem internet; motor local continua determinístico e honesto.
- [x] Todos os provedores elegíveis para todas as categorias; estratégias e fallback limitado implementados.
- [x] Revisão visual da UI nova em navegador (móvel e desktop).
- [x] Migração 2 validada em banco v1 com preservação de dados e backup local validado.
- [x] Commit/push no GitHub, deploy em preview/produção com migração 2 no D1 e validação remota.
