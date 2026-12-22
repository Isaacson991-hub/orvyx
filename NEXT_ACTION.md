# ORVYX — NEXT_ACTION

## Última tarefa concluída

Entrega concluída. Código enviado para https://github.com/Isaacson991-hub/orvyx (branch `main`): 161 arquivos com SHAs de blob idênticos ao commit local, sem segredos ou artefatos gerados; CI do GitHub Actions aprovada (npm ci, typecheck, lint, test, build). Produção publicada e validada em https://orvyx-b20gfr.freebuff.site (D1, segredo, `/api/health` 200, teste de fumaça 33/33). Preview restaurado ao código limpo (rota temporária de sincronização removida, 404).

## Tarefa em andamento

Nenhuma. A entrega solicitada foi finalizada.

## Próxima tarefa

Nenhuma obrigatória. Itens opcionais estão em `DEVELOPMENT_ROADMAP.md` (e-mail, screenshots, exportação/importação, limpeza de contas de teste, carga e observabilidade).

## Contexto necessário

- Produção: https://orvyx-b20gfr.freebuff.site. Preview: https://orvyx-b20gfr-preview.freebuff.site.
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`.
- Repositório: `Isaacson991-hub/orvyx` (público, branch `main`, CI verde).
- Versões críticas: Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 com 100.000 iterações.
- Segredos ficam no Freebuff Sites; nenhum valor de segredo deve ser escrito em arquivo, comando ou resposta.

## Critérios de conclusão

- [x] `npm run typecheck`, `npx eslint .`, `npm test` (45/45), `npm run build` e CI aprovados.
- [x] Aplicação local funciona sem chaves de API.
- [x] URL pública responde e os fluxos principais foram verificados (smoke 33/33).
- [x] Repositório remoto contém o código completo, sem segredos, `node_modules`, bancos ou `.env`.
