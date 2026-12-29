# ORVYX — NEXT_ACTION

## Última tarefa concluída

Estabilização e integração Supabase real (2026-12-29): conexão PostgreSQL real validada no projeto `hakdzosootiraspbjlfo` (PostgreSQL 17.12, TLS verificado com Supabase Root 2021 CA, consultas ~7–8 ms); adaptador e script de migração corrigidos para TLS; políticas RLS corrigidas para `auth.uid()::text`; migração 6 adicionada para privilégios mínimos; `close()` aguarda `pool.end()`; seleção de motor falha claramente sem fallback silencioso. Migrações 1–6 aplicadas no Supabase (schema **6**, 18 tabelas, 17 FKs, 39 índices, RLS em 18 tabelas, 16 políticas, `authenticated` só DML, `anon` sem privilégios), schema público sem dados. Testes reais aprovados: RLS, fluxo de domínio completo com limpeza, persistência entre pools, transferência/checksums/FKs/rollback em schemas temporários, dry-run e `--verify-only`. Suíte: **11 arquivos / 91 testes aprovados** com `SUPABASE_DB_URL` (90 + 1 ignorado sem a variável); `typecheck`, `lint` (0 avisos) e `build` aprovados. Produção e D1 intactos.

## Próxima ação concreta

1. **Exportar o D1 remoto (bloqueio atual):** preferir a rota temporária já implementada `POST /api/admin/d1-export` no runtime do Freebuff: definir `ORVYX_D1_EXPORT_TOKEN` forte e `ORVYX_DB=d1` (modo explícito de transição) no deployment de exportação, publicar somente com autorização, chamar a rota com `Authorization: Bearer <token>`, salvar `backups/orvyx-d1-export.json` e conferir o SHA-256. Alternativas: `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_D1_DATABASE_ID` com `npm run db:export:d1 -- --source d1` ou export pelo suporte do Freebuff Sites. Remover rota, token e binding D1 depois da migração.
2. **Importar e validar:** `npm run db:migrate:supabase -- --input backups/d1-export.json` (simulação), `--apply` em destino vazio e `--verify-only`; conferir contagens, checksums SHA-256, FKs e titularidade. Fazer backup lógico pós-importação.
3. **Validar a aplicação contra o banco importado** (testes, RLS, smoke com limpeza) antes de qualquer corte.
4. **Produção (somente com autorização explícita):** publicar com `SUPABASE_DB_URL`/`ORVYX_DB=supabase`, confirmar `/api/health` (`Supabase PostgreSQL`, schema 6) e smoke; manter o D1 intacto como rollback. Só desativar o D1 depois da confirmação e de nova autorização.
5. **GitHub:** sincronizar esta sessão na branch `sync/validated-workspace-2026-12-26` (PR #1) por commits aditivos e aguardar autorização para merge; `main` permanece em `b89955c`.

## Pendências conhecidas

- **BLOQUEADA — exportação do D1 remoto:** credenciais Cloudflare ausentes e rota temporária de exportação ainda não publicada no runtime real (exige autorização). O endpoint e o script estão prontos; a rota foi testada localmente com binding simulado. Nenhum dado foi inventado.
- **AGUARDANDO AUTORIZAÇÃO:** importação real dos dados no schema público, corte de produção para Supabase, desativação do D1 e merge do PR #1.
- **AÇÃO MANUAL OPCIONAL:** configurar o segredo `SUPABASE_DB_URL` no GitHub para o teste real condicional da CI; avaliar "Enforce SSL on incoming connections" no dashboard Supabase; configurar backup lógico independente periódico.
- **Autenticação:** própria mantida; usuários ORVYX não têm identidade automática em `auth.users`; a RLS falha fechada para JWT Supabase comum. Migração para Supabase Auth exige plano aprovado.

## Contexto necessário

- Produção (inalterada): https://orvyx-b20gfr.freebuff.site (D1, schema 4). Preview: https://orvyx-b20gfr-preview.freebuff.site (D1, schema 4).
- Repositório: `Isaacson991-hub/orvyx`; `main` em `b89955c28f2727c2fa087dfb81ccfdfcdfa2e076`; PR #1: https://github.com/Isaacson991-hub/orvyx/pull/1; head final da sessão anterior `0bc05f74b91e743f0b6baa0acd1780c9e38a4725`.
- Supabase: `hakdzosootiraspbjlfo`; pooler `aws-1-us-west-2.pooler.supabase.com:5432`; PostgreSQL 17.12; schema 6; RLS ativa; dados públicos vazios.
- Schema: PostgreSQL/Supabase **6** (migrações 1–6 + RLS + privilégios mínimos); SQLite/D1 **4** (migrações 1–4).
- Modelos padrão: local `orvyx-local-v1`, Gemini `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-120b`, OpenRouter `openai/gpt-4o-mini`; fallback `MAX_ATTEMPTS = 3`.
- Segredos: `ORVYX_ENCRYPTION_KEY`, `SUPABASE_DB_URL`, `ORVYX_DB=supabase` somente no servidor. Nenhum valor secreto em arquivo, comando, log ou resposta.
- Procedimentos: `docs/SUPABASE_SETUP.md` (guia principal), `docs/BACKUP.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOY.md`, `docs/CONTINUITY.md`.
