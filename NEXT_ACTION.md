# ORVYX — NEXT_ACTION

## Última tarefa concluída

Preparação segura da exportação D1 de produção sem Cloudflare (2026-12-29): compatibilidade PR #1 × D1 schema 4 confirmada; exportador agora lê 17 tabelas + `_migrations` em um único batch D1 (snapshot consistente) e recusa tabelas ausentes/desconhecidas; modo `ORVYX_DB_READ_ONLY=1` bloqueia gravações durante a janela de exportação; segredo `ORVYX_D1_EXPORT_TOKEN` (64 hex, valor só em `.secrets/orvyx-d1-export-token`, modo 600, ignorado) configurado em produção sem deploy; artefato de rollback de 26/12 preservado em `backups/rollback-production-20261226/freebuff-sites-build/manifest.json` com `SHA256SUMS.txt`. Testes: 12 arquivos / 96 testes; typecheck, lint e build aprovados. Procedimento completo em `docs/SUPABASE_SETUP.md` §12. Produção, D1, Supabase e `main` intactos; nenhum deploy, merge ou remoção de D1.

## Próxima ação concreta (somente com autorização explícita)

1. **Deploy temporário de produção** com `ORVYX_DB=d1`, `ORVYX_DB_READ_ONLY=1` e `ORVYX_D1_EXPORT_TOKEN` (já configurado): `sites_setup prepare_next`, definir os dois segredos, `sites deploy` com novo `requestId`. Conferir `/api/health` = D1 schema 4 e escrita bloqueada (503 `DATABASE_READ_ONLY`).
2. **Exportar:** `POST /api/admin/d1-export` com `Authorization: Bearer <token>` (ler token de `.secrets/orvyx-d1-export-token`, nunca imprimir); salvar `backups/orvyx-d1-export.json`; gerar `sha256sum`; validar JSON, contagens, checksums e FKs/titularidade com `npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json` (simulação).
3. **Importar e validar:** `--apply` no schema `public` vazio; `--verify-only`; backup `db:backup:supabase`; testes/RLS e smoke com dois usuários em ambiente de teste.
4. **Corte (nova autorização):** publicar produção com Supabase (`SUPABASE_DB_URL`, `ORVYX_DB=supabase`, sem `ORVYX_DB_READ_ONLY`), confirmar `/api/health` schema 6; manter D1 intacto como rollback.
5. **Rollback exato:** `sites deploy` com `manifestPath` `backups/rollback-production-20261226/freebuff-sites-build/manifest.json`, depois sobrescrever `ORVYX_DB_READ_ONLY`/`ORVYX_D1_EXPORT_TOKEN` com vazio e redeploy. Redeploy de verificação: `(cd backups/rollback-production-20261226 && sha256sum -c SHA256SUMS.txt)`.
6. **Limpeza/merge (nova autorização):** remover rota, token, flag e binding D1; só então desativar D1 após confirmação; merge do PR #1 após autorização.

## Pendências conhecidas

- **AGUARDANDO AUTORIZAÇÃO:** deploy temporário de produção para exportar; importação real; corte para Supabase; desativação do D1; merge do PR #1.
- **AÇÃO MANUAL OPCIONAL:** configurar `SUPABASE_DB_URL` no GitHub para CI real; avaliar "Enforce SSL" no dashboard Supabase; backup lógico periódico.
- **Autenticação:** própria mantida; usuários ORVYX não têm identidade em `auth.users`; RLS falha fechada para JWT Supabase comum (ponte exige plano aprovado).

## Contexto necessário

- Produção (inalterada): https://orvyx-b20gfr.freebuff.site (D1, schema 4). Preview: https://orvyx-b20gfr-preview.freebuff.site (D1, schema 4).
- Segredo de produção `ORVYX_D1_EXPORT_TOKEN` configurado (2026-12-29) sem efeito no build atual; valor somente em `.secrets/orvyx-d1-export-token` (ignorado). Rollback build de 26/12 em `backups/rollback-production-20261226/`.
- Repositório: `Isaacson991-hub/orvyx`; `main` em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; PR #1 head `d45728b80d46dbbd5bf99fda3f62b215922b9d30`, aberto, `mergeable_state: clean`. Workspace local contém preparo adicional ainda não sincronizado ao PR.
- Supabase: `hakdzosootiraspbjlfo`; pooler `aws-1-us-west-2.pooler.supabase.com:5432`; PostgreSQL 17.12; schema 6; RLS ativa; dados públicos vazios.
- Schema: PostgreSQL/Supabase **6**; SQLite/D1 **4**.
- Segredos: `ORVYX_ENCRYPTION_KEY`, `SUPABASE_DB_URL`, `ORVYX_DB`, `ORVYX_D1_EXPORT_TOKEN` somente no servidor. Nenhum valor em arquivo rastreado, comando, log ou resposta.
- Documentação: `docs/SUPABASE_SETUP.md` §12 (procedimento/rollback/validação), `docs/BACKUP.md`, `docs/DEPLOY.md`, `docs/ARCHITECTURE.md`, `docs/CONTINUITY.md`.
