# ORVYX — NEXT_ACTION

## Última tarefa executada (2026-12-29)

Autorização controlada executada parcialmente:

- PR #1 sincronizado com os ajustes locais (branch `sync/validated-workspace-2026-12-26`); `main` preservada em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; nenhum merge.
- Deploy temporário de produção publicado com `ORVYX_DB=d1`, `ORVYX_DB_READ_ONLY=1` e `ORVYX_D1_EXPORT_TOKEN`: health D1 schema 4; escrita bloqueada com 503 `DATABASE_READ_ONLY`.
- **Exportação real do D1 concluída:** `backups/orvyx-d1-export.json` (797.741 bytes; SHA-256 `26aa2ed5900a94eb3bdde4cc990252ea64b00b41f7217510b8f44c61e467a19c`; 18 tabelas, 905 linhas, `_migrations` 1–4; 901 linhas de dados). Contagens, checksums por tabela, 17 FKs e titularidade validados pela simulação do migrador (`dry-run`, exit 0).
- **Importação bloqueada:** o schema `public` do Supabase NÃO está vazio — tem 516 linhas prévias criadas em 2026-12-29T04:37–04:38Z (47 users, 2 conversations, etc.), provavelmente resíduo de teste da sessão anterior. O migrador recusa destino não vazio (`TARGET_NOT_EMPTY`). Nada foi apagado ou importado no Supabase.
- Backup prévio do Supabase atual: `backups/orvyx-supabase-pre-import-20261229-0920.json` (516 linhas; SHA-256 `4af1fe5a194e374f0c74b11abd68ed8c518bb75f0ad0e44a5b267626d7e3fbd6`).
- Produção restaurada para o deploy anterior exato (`request_hash a8f0e009f36080bcbde93975269d3786d635a5b07d313910d6d1b22560569285`, mesmo do deploy de 26/12): `/api/health` = D1 schema 4; rota de exportação 404; login inválido 401 (escrita normal). `ORVYX_DB_READ_ONLY` foi alterado para `0`; `ORVYX_DB=d1` e `ORVYX_D1_EXPORT_TOKEN` seguem configurados e inertes no build restaurado.
- D1 intacto: `d1Bytes` 3.280.896; `d1Writes` mensal 10192, sem alteração relevante; nenhuma exclusão/rotação de binding.
- Build: `next.config.ts` recebeu `serverExternalPackages: ["pg-cloudflare"]` para corrigir falha conhecida do OpenNext 1.20.12 (pg-cloudflare/dist/index.js ausente no bundle). `prepare_next` passou após o ajuste.

## Próxima ação concreta (exige decisão/autorização)

1. **Decidir o destino da importação:** as 516 linhas atuais do schema `public` do Supabase são resíduos de teste de 2026-12-29 04:37–04:38 UTC (backup já feito). Para importar o D1 real é preciso autorização explícita para limpar/substituir esse schema `public` (ou indicar um projeto/schema Supabase vazio). Sem essa autorização, a importação permanece bloqueada e nenhum dado do Supabase foi alterado.
2. **Após autorização:** limpar o schema `public` preservando o backup; rodar `npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json --apply` e `--verify-only`; gerar backup pós-importação; conferir contagens/FKs/titularidade.
3. **Corte (nova autorização separada):** publicar produção com Supabase (`SUPABASE_DB_URL`, `ORVYX_DB=supabase`, sem `ORVYX_DB_READ_ONLY=1`), confirmar `/api/health` schema 6 e smoke; manter D1 intacto como rollback.
4. **Limpeza/merge (nova autorização):** remover rota, token, flag e binding D1; só então desativar D1 após confirmação; merge do PR #1 após autorização.
5. **Importante antes de novo export:** qualquer escrita feita em produção no D1 após 2026-12-29T09:20:18Z não está no arquivo exportado; um novo export somente leitura será necessário antes do corte se houver novas gravações.

## Pendências conhecidas

- **BLOQUEADA — importação real:** destino Supabase `public` não vazio (516 linhas de teste; backup em `backups/`). Não apagar sem autorização.
- **AGUARDANDO AUTORIZAÇÃO:** limpeza/isolamento do Supabase para importar; corte de produção; desativação do D1; merge do PR #1.
- **AÇÃO MANUAL OPCIONAL:** configurar `SUPABASE_DB_URL` no GitHub para CI real; avaliar "Enforce SSL" no dashboard Supabase; backup lógico periódico.
- **Autenticação:** própria mantida; usuários ORVYX não têm identidade em `auth.users`; RLS falha fechada para JWT Supabase comum (ponte exige plano aprovado).

## Contexto necessário

- Produção (restaurada): https://orvyx-b20gfr.freebuff.site (D1, schema 4; build de 26/12). Preview: https://orvyx-b20gfr-preview.freebuff.site (D1, schema 4).
- Segredos de produção: `ORVYX_D1_EXPORT_TOKEN` (valor em `.secrets/orvyx-d1-export-token`), `ORVYX_DB=d1`, `ORVYX_DB_READ_ONLY=0`, `ORVYX_ENCRYPTION_KEY`. Todos inertes no build restaurado.
- Rollback build de 26/12 em `backups/rollback-production-20261226/` (`SHA256SUMS.txt` OK).
- Repositório: `Isaacson991-hub/orvyx`; `main` em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; PR #1 branch `sync/validated-workspace-2026-12-26` com os ajustes de preparo/exportação.
- Supabase: `hakdzosootiraspbjlfo`; pooler `aws-1-us-west-2.pooler.supabase.com:5432`; PostgreSQL 17.12; schema 6; RLS ativa; `public` com 516 linhas prévias (bloqueio da importação).
- Schema: PostgreSQL/Supabase **6**; SQLite/D1 **4**.
- Documentação: `docs/SUPABASE_SETUP.md` §12 (procedimento/rollback/validação), `docs/BACKUP.md`, `docs/DEPLOY.md`, `docs/ARCHITECTURE.md`, `docs/CONTINUITY.md`.
