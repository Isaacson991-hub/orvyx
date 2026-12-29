# ORVYX — Supabase PostgreSQL: conexão, migrações, segurança e operação

Atualizado em 2026-12-29 (UTC). Este documento registra apenas o que foi executado e verificado de fato; itens bloqueados estão marcados.

## 1. Estado verificado em 2026-12-29

| Item | Estado |
|---|---|
| Projeto Supabase | `hakdzosootiraspbjlfo` — `ACTIVE_HEALTHY` no dashboard; conexão PostgreSQL real funcionando. |
| Endpoint usado | Pooler Supavisor `aws-1-us-west-2.pooler.supabase.com:5432` (modo sessão), banco `postgres`, usuário `postgres.hakdzosootiraspbjlfo`. Senha nunca é exibida ou registrada. |
| Versão do servidor | PostgreSQL 17.12 (x86_64-pc-linux-gnu). |
| TLS | Verificação de certificado e hostname ativa com a raiz pública **Supabase Root 2021 CA** (SHA-256 `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`). Handshake inicial ~175 ms; consultas simples ~7–8 ms. |
| Schema aplicado | Migrações **1 a 6** registradas em `_migrations`; 18 tabelas (17 de dados + `_migrations`), 17 chaves estrangeiras, 39 índices. |
| RLS | Ativa nas 18 tabelas; 16 políticas `orvyx_owner_all` (`auth.uid()::text`) nas tabelas de usuário; `rate_limits` e `_migrations` sem política. `authenticated` tem somente `SELECT, INSERT, UPDATE, DELETE`; `anon` sem privilégios. |
| Dados no Supabase | **Vazios** (somente as 6 linhas de `_migrations`). Nenhum dado inventado foi importado. A importação real depende da exportação do D1 remoto. |
| Produção | **Inalterada**: continua em Cloudflare D1 (schema 4). O corte para Supabase exige importação validada e autorização explícita. |
| D1 | **Intacto** como origem e rollback. Exportação remota bloqueada por falta de credenciais Cloudflare. |

> Observação sobre `pg_stat_ssl`: pela conexão do pooler, `pg_stat_ssl.ssl` pode aparecer `false` quando a opção "Enforce SSL" do Supabase está desligada, porque o trecho pooler→Postgres é interno. O trecho cliente→pooler usa TLS com verificação (a conexão falha se o certificado não for confiável). Ativar "Enforce SSL on incoming connections" no dashboard é uma ação manual opcional (provoca reinício do banco).

## 2. Segredos (somente servidor)

| Nome | Obrigatório | Função |
|---|---|---|
| `SUPABASE_DB_URL` | sim, para Supabase | Connection string do pooler. **Nunca** `NEXT_PUBLIC_*`, frontend, Git, log ou chat. |
| `ORVYX_DB` | recomendado (`supabase`) | Força PostgreSQL e falha com `SUPABASE_DB_URL_MISSING`/`DATABASE_CONFIG_INVALID`; nunca cai para D1/SQLite. Vazio/auto usa Supabase se houver URL; em produção sem Supabase falha fechado (`SUPABASE_DB_URL_MISSING`). `sqlite` é bloqueado em produção (`SQLITE_DISABLED_IN_PRODUCTION`). `d1` é modo explícito temporário de transição e falha com `D1_UNAVAILABLE` sem binding. |
| `ORVYX_D1_EXPORT_TOKEN` | temporário | Token forte (>= 24 caracteres) que habilita `POST /api/admin/d1-export` no runtime do Freebuff. Sem ele a rota responde 404. Remover após a exportação. |
| `SUPABASE_CA_CERT` | não | PEM alternativo de âncora TLS. Por padrão usa a raiz pública embutida em `database/supabase-ca.ts`. |
| `SUPABASE_DB_POOL_MAX` | não | Pool máximo por instância (padrão 3; 1–10). |
| `SUPABASE_DB_SSL_REJECT_UNAUTHORIZED` | não | `0` somente em teste local controlado. O padrão é verificação completa. |

Nenhum valor secreto é impresso por scripts. `database/supabase-ca.ts` contém apenas um certificado público.

## 3. Conexão e seleção de motor

- `database/postgres.ts`: `pg` com pool (`max` 3, `idleTimeoutMillis` 10 s, `connectionTimeoutMillis` 10 s, `application_name=orvyx`), `ssl` explícito com CA e verificação de hostname. Parâmetros `sslmode`/`sslrootcert`/`sslcrl` da URL são removidos para não enfraquecer a verificação. `close()` aguarda `pool.end()`.
- Tradução SQL: `?` → `$1..$n`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`, normalização de booleanos/`undefined`/objetos, bigint/numeric → número.
- Erros do driver viram códigos estáveis (`DATABASE_UNAVAILABLE`, `DATABASE_CONFLICT`, `DATABASE_FOREIGN_KEY`, `DATABASE_CONSTRAINT`, `DATABASE_PERMISSION`, `DATABASE_CONFIG_INVALID`, `DATABASE_ERROR`) sem SQL, parâmetros ou credenciais.
- `database/index.ts`: `ORVYX_DB=supabase` ou `SUPABASE_DB_URL` presente → Supabase. Em produção sem Supabase falha fechado (`SUPABASE_DB_URL_MISSING`); não há fallback automático para D1 nem SQLite. SQLite só em desenvolvimento/testes; D1 somente com `ORVYX_DB=d1` explícito na transição. Falha de conexão não troca de banco; a API responde 503 e `/api/health` mostra o motor e o schema ativos. Os testes fixam `ORVYX_DB=sqlite` no `vitest.config.ts` para nunca gravar acidentalmente no Supabase real.
- Diagnóstico seguro (sem imprimir a URL): `ORVYX_DB=supabase npm run db:migrate` mostra motor, versão e tabelas.

## 4. Migrações

Fonte única: `database/postgres-migrations.ts`; SQL gerado em `supabase/migrations/0001..0006_*.sql` por `npm run db:supabase:sql`. Todas são idempotentes e registradas em `_migrations`.

| Versão | Nome | Conteúdo |
|---|---|---|
| 1 | `initial_schema` | 15 tabelas de dados, índices e FKs. |
| 2 | `universal_intelligence_routing` | `user_settings.routing_strategy`, `provider_metrics`, `routing_decisions`. |
| 3 | `gemini_default_model_update` | Modelo Gemini padrão. |
| 4 | `provider_health_and_groq_model_update` | `providers.last_error_kind` e modelo Groq. |
| 5 | `supabase_row_level_security` | RLS nas 18 tabelas; 16 políticas `orvyx_owner_all`; `rate_limits`/`_migrations` só serviço. |
| 6 | `supabase_minimal_table_grants` | Remove privilégios extras herdados (TRUNCATE/REFERENCES/TRIGGER) de `authenticated` e zera `anon`; mantém apenas `SELECT, INSERT, UPDATE, DELETE` nas 16 tabelas de usuário. |

Aplicação: `ORVYX_DB=supabase npm run db:migrate` (também ocorre de forma preguiçosa no primeiro uso). Idempotência verificada: segunda execução manteve schema 6 sem alterações.

## 5. Autenticação própria x `auth.uid()` e RLS

- A autenticação própria (PBKDF2-SHA256 100.000 iterações, sessões opacas com hash SHA-256, cookie `HttpOnly`/`SameSite=Lax`/`Secure` em HTTPS, expiração 30 dias, proteção de rotas, CSRF, rate limit, auditoria) foi mantida. Os hashes existentes não são importáveis ao Supabase Auth sem reset de senha.
- Os IDs de usuário da ORVYX são UUID em coluna `TEXT`. O `auth.uid()` real do Supabase retorna `uuid`; por isso as políticas usam `auth.uid()::text` (corrigido nesta sessão; sem o cast a política falharia no Supabase real).
- **Estratégia de autorização:** o backend acessa o PostgreSQL com a credencial de serviço do servidor (papel `postgres`, dono das tabelas) e aplica `user_id`/sessão em todas as consultas de domínio. A RLS é defesa em profundidade para acesso direto via API Supabase: `anon` não tem privilégios; `authenticated` só acessa linhas cujo `id`/`user_id` seja igual ao `sub` do JWT Supabase. Como os usuários da autenticação própria **não** têm identidade automática em `auth.users`, um JWT Supabase comum não corresponde a nenhum usuário ORVYX — a RLS falha fechada (nega). Não há ponte automática entre as duas identidades; qualquer integração futura exige plano aprovado de mapeamento/migração.
- A `service_role` key e `SUPABASE_DB_URL` nunca vão ao frontend.
- **Teste real (transação revertida):** usuário autorizado leu apenas a própria conversa e o próprio registro em `users`; update/delete cruzar usuário afetaram 0 linhas; insert em nome de outro usuário falhou com `42501`; `anon` falhou com `42501`; UUID autenticado desconhecido viu 0 linhas. O mesmo cenário é coberto em PGlite com `auth.uid()` retornando `uuid`.

## 6. Backup

- Backup de código antes desta sessão: `backups/orvyx-pre-stabilization-1798516499.tgz` (550.665 bytes, `.env.local`/`node_modules`/`backups` excluídos, `gzip -t` OK, SHA-256 `20552f521163d05a4f349b93f0f7ab021e5ab7883d7c28da8033d79152562212`).
- Backup Supabase pré-importação (schema 5): `backups/orvyx-supabase-pre-import-20261229-040638.json` (18 tabelas, 5 linhas, SHA-256 `9f2b180b62ee7c5812ece81c1f52ba0508dcc22f924feb8295b448b7eef79197`).
- Backup Supabase pós-migração (schema 6, dados vazios): `backups/orvyx-supabase-post-migration-20261229-042044.json` (18 tabelas, 6 linhas de `_migrations`, SHA-256 `d388b0d0459cb960954e628a44f6a815dcd686ab884f54bbb9a3f607eda05c8b`).
- Comando: `npm run db:backup:supabase -- --out backups/arquivo.json` (exporta 17 tabelas de dados + `_migrations`, contagens e SHA-256 por tabela). Pode ser usado em qualquer plano; backups automáticos/PITR do Supabase não são presumidos.
- Restauração: importar em banco/schema **vazio** com `npm run db:migrate:supabase -- --input backups/arquivo.json --apply`; validar com `--verify-only`. O import roda em transação única e reverte em qualquer divergência.

## 7. Transferência D1 → Supabase

- `npm run db:export:d1 -- --source sqlite --db-path ./data/orvyx.db --out backups/export.json` (testado localmente).
- `npm run db:export:d1 -- --source d1 --out backups/d1-export.json` requer `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_D1_DATABASE_ID`. **Não executado:** credenciais ausentes no ambiente.
- **Alternativa sem acesso ao dashboard Cloudflare (implementada):** exportação pelo binding D1 no runtime autorizado do Freebuff. Definir `ORVYX_D1_EXPORT_TOKEN` (forte, >= 24 caracteres; `openssl rand -hex 32`) como segredo de servidor, manter o deployment atual em D1 com `ORVYX_DB=d1` explícito durante a janela de exportação e publicar a rota temporária apenas com autorização. Executar:
  ```bash
  curl -fsS -X POST \
    -H "Authorization: Bearer $ORVYX_D1_EXPORT_TOKEN" \
    "https://orvyx-b20gfr.freebuff.site/api/admin/d1-export" \
    -o backups/orvyx-d1-export.json
  sha256sum backups/orvyx-d1-export.json
  npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json
  ```
  A rota responde 404 sem token configurado, 401 com token errado, 503 sem binding e 200 com o JSON verificável (`sourceEngine: d1`, contagens e SHA-256 por tabela). `Cache-Control: no-store`; nem dados nem token são registrados em log. **Não publicada nesta sessão:** exige autorização de deploy no ambiente de produção. Após a exportação validada, remover a rota, o segredo e o binding D1.
- `npm run db:migrate:supabase -- --input <export.json>` valida o arquivo e simula (sem escrita). `--apply` aplica migrações e importa em transação única para destino vazio; `--verify-only` confere contagens, checksums SHA-256, FKs e titularidade.
- **Evidência real (schema temporário no Supabase, removido ao final):** migrações 1–6 aplicadas; 9 linhas importadas com `batchSize=1`; checksums e contagens conferiram; FK órfã rejeitada antes de escrita; duplicidade no meio da importação revertida (0 usuários/0 mensagens) e nova tentativa confirmada. Schemas temporários removidos (`remaining: 0`). No schema `public`, a simulação e o `--verify-only` passaram sobre o backup pós-migração.
- **Pendente:** exportação real do D1 remoto. Sem ela, o Supabase fica com dados vazios e a produção não é cortada. Não há dados inventados.

## 8. Rollback

1. Não alterar o D1 nem o deploy atual até a validação completa.
2. Se a transição para Supabase falhar, remover `ORVYX_DB=supabase`/`SUPABASE_DB_URL` do ambiente e voltar ao deploy que usa D1.
3. Dados gravados apenas no Supabase após o corte devem ser exportados com `db:backup:supabase` antes de qualquer rollback; se necessário, restaurar o backup validado.
4. O backup de código desta sessão permite voltar o código ao estado anterior à estabilização.

## 9. Deploy

- Produção atual (`https://orvyx-b20gfr.freebuff.site`) e preview continuam no D1 (schema 4), sem alteração nesta sessão.
- Para preparar preview/produção no Supabase (somente com autorização): salvar `SUPABASE_DB_URL` e `ORVYX_DB=supabase` como segredos de servidor no ambiente, publicar e conferir `GET /api/health` → `database: "Supabase PostgreSQL"`, `schemaVersion: 6`. Não publicar antes da importação validada. O código atual não faz mais fallback automático para D1; um deployment de exportação antes do corte deve usar `ORVYX_DB=d1` explícito para continuar servindo os dados atuais enquanto exporta.
- Nenhuma migração automática de produção, merge automático ou force push é feito pela CI.

## 10. Monitoramento e verificação

- `GET /api/health`: retorna `ok`, `database`, `schemaVersion`, `schemaLatest`. Em falha de banco: HTTP 503 `UNHEALTHY` sem detalhes internos.
- Logs do adaptador registram apenas códigos (`DATABASE_*`), nunca SQL, parâmetros ou connection string.
- Verificar periodicamente: saúde do projeto no dashboard, `npm run db:migrate` (motor/schema), `npm run db:backup:supabase`, contagens/checksums, uso do pool (`SUPABASE_DB_POOL_MAX`), latência e erros 503.
- CI (`.github/workflows/ci.yml`): typecheck, lint, testes (Vitest, inclui PGlite e o teste real condicional quando `SUPABASE_DB_URL` está definido) e build. Um passo separado e condicional roda o teste real do Supabase somente fora de pull request quando o segredo `SUPABASE_DB_URL` estiver configurado no repositório; sem segredo, o teste é ignorado.
- **Ações manuais recomendadas:** configurar o segredo `SUPABASE_DB_URL` no GitHub (Settings → Secrets and variables → Actions) se quiser o teste real na CI; avaliar "Enforce SSL on incoming connections" no dashboard Supabase; configurar rotina de backup lógico independente.

## 11. Bloqueios atuais

- Exportação do D1 remoto: rota administrativa temporária implementada e testada localmente; a execução no runtime real depende de autorização para publicar com `ORVYX_D1_EXPORT_TOKEN` (ou credenciais Cloudflare/export do suporte).
- Migração real dos dados, corte de produção e desativação do D1 aguardam essa exportação e autorização explícita.
- Merge do PR #1 aguarda autorização explícita.
