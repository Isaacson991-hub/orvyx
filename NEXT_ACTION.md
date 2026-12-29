# ORVYX — NEXT_ACTION

## Última tarefa concluída

Finalização mestre e preparação Supabase (2026-12-28): auditoria do workspace/GitHub, backup de código, adaptador PostgreSQL/Supabase com seleção Supabase → D1 legado → SQLite, migrações PostgreSQL 1–5 (schema 5 com RLS e políticas `auth.uid()`), exportação/importação verificável com checksums/FKs/rollback, scripts de backup/restauração e testes reais em PostgreSQL/PGlite. Suíte: **11 arquivos / 90 testes (89 aprovados + 1 ignorado)**; `typecheck`, `lint` (0 avisos) e `build` aprovados. O projeto Supabase conectado está `UNHEALTHY` e `SUPABASE_DB_URL` não existe no ambiente, então nenhuma migração remota foi executada.

## Próxima ação concreta

1. **GitHub:** revisar o PR #1 (`sync/validated-workspace-2026-12-26` → `main`). Estado verificado após a migração Supabase: branch atualizada até `2110a03` (34 commits, 56 arquivos, +3431/−288; CI `verify` aprovada na execução 52413106536), com commit de documentação no topo; `mergeable: true`. O merge aguarda autorização humana explícita; não foi executado; `main` permanece em `b89955c`.
2. **Supabase:** restaurar a saúde do projeto `hakdzosootiraspbjlfo` (ou indicar outro projeto saudável) e salvar `SUPABASE_DB_URL` do pooler como segredo **de servidor** no Freebuff Sites/projeto Freebuff (nunca no Git nem em variável `NEXT_PUBLIC_*`).
3. **Migração de teste:** exportar o D1 (`npm run db:export:d1 -- --source d1 --out backups/d1-export.json`, requer `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`) ou usar uma cópia SQLite; em projeto Supabase de teste vazio rodar `ORVYX_DB=supabase npm run db:migrate`, depois `npm run db:migrate:supabase -- --input backups/d1-export.json --apply` e `--verify-only`; rodar testes e smoke apontando para o banco de teste.
4. **Produção (somente com autorização explícita):** publicar com `SUPABASE_DB_URL`/`ORVYX_DB=supabase`, confirmar `/api/health` (`Supabase PostgreSQL`, schema 5) e smoke 40/40; manter o D1 intacto como rollback. Só desativar o D1 depois da confirmação e de nova autorização.

## Pendências conhecidas

- **BLOQUEADA — Supabase remoto:** projeto conectado `hakdzosootiraspbjlfo` com banco/auth/rest/storage `UNHEALTHY` (HTTP 544/timeout; apenas pooler ativo). Nenhum schema aplicado, nenhuma restauração real testada, nenhuma alteração de produção.
- **BLOQUEADA — exportação do D1 remoto:** falta credencial Cloudflare ou export pelo suporte do Freebuff Sites; o script `db:export:d1 -- --source d1` está pronto, mas só o caminho SQLite foi testado localmente.
- **AGUARDANDO AUTORIZAÇÃO:** merge do PR #1 na `main`, corte de produção para Supabase e desativação do D1. Nenhuma dessas ações foi executada.
- **Autenticação Supabase:** não substituída; hashes PBKDF2 atuais não são importáveis para o Supabase Auth sem reset de senha. Autenticação própria, sessões, proteção de rotas e RLS PostgreSQL seguem ativos e testados.
- Contas técnicas antigas em preview/produção preservadas e não enumeradas por falta de acesso ao D1.
- Cota diária gratuita do Groq pode retornar HTTP 429 (tratado como falha temporária); repetir teste real quando renovar.

## Contexto necessário

- Produção (inalterada): https://orvyx-b20gfr.freebuff.site (D1, schema 4). Preview: https://orvyx-b20gfr-preview.freebuff.site (D1, schema 4).
- Repositório: `Isaacson991-hub/orvyx`; `main` em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; PR #1: https://github.com/Isaacson991-hub/orvyx/pull/1.
- Modelos padrão: local `orvyx-local-v1`, Gemini `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-120b`, OpenRouter `openai/gpt-4o-mini`; fallback `MAX_ATTEMPTS = 3`.
- Schema: PostgreSQL/Supabase **5** (migrações 1–5 + RLS); SQLite/D1 **4** (migrações 1–4).
- Versões críticas: Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 100.000 iterações, `pg` 8.16.3 (servidor), PGlite 0.3.11 (apenas testes).
- Segredos: `ORVYX_ENCRYPTION_KEY` e `SUPABASE_DB_URL` somente no servidor. Nenhum valor secreto em arquivo, comando, log ou resposta.
- Procedimentos: `docs/BACKUP.md` (backup, restauração, migração D1 → Supabase, rollback), `docs/ARCHITECTURE.md` (adaptadores e RLS), `docs/DEPLOY.md` (transição), `docs/CONTINUITY.md` (registro completo).
