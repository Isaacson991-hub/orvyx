# Backup, restauração e migrações

Este documento registra apenas procedimentos efetivamente testados na ORVYX.

## Estado em 2026-12-29

| Item | Estado |
|---|---|
| Backup de código antes da estabilização | Comprovado: `backups/orvyx-pre-stabilization-1798516499.tgz` (550.665 bytes, `.env.local`, `node_modules`, `backups` e artefatos gerados excluídos; `gzip -t` OK; SHA-256 `20552f521163d05a4f349b93f0f7ab021e5ab7883d7c28da8033d79152562212`). |
| Conexão Supabase real | **Validada.** Projeto `hakdzosootiraspbjlfo`, pooler `aws-1-us-west-2.pooler.supabase.com:5432`, PostgreSQL 17.12, TLS verificado com Supabase Root 2021 CA, consultas ~7–8 ms. |
| Migrações PostgreSQL/Supabase | **Aplicadas no projeto real:** 1–6 (`schema 6`), incluindo cast `auth.uid()::text` nas políticas RLS e migração 6 de privilégios mínimos. Idempotência confirmada em segunda execução. |
| Backups lógicos do Supabase | Pré-importação (schema 5, vazio): `backups/orvyx-supabase-pre-import-20261229-040638.json` (18 tabelas, 5 linhas, SHA-256 `9f2b180b62ee7c5812ece81c1f52ba0508dcc22f924feb8295b448b7eef79197`). Pós-migração (schema 6, sem dados): `backups/orvyx-supabase-post-migration-20261229-042044.json` (18 tabelas, 6 linhas de `_migrations`, SHA-256 `d388b0d0459cb960954e628a44f6a815dcd686ab884f54bbb9a3f607eda05c8b`). |
| RLS e privilégios mínimos | **Testados no Supabase real** (transação revertida): 18 tabelas com RLS, 16 políticas `orvyx_owner_all` com `auth.uid()::text`, `authenticated` só com DML nas 16 tabelas de usuário, `anon` sem privilégios; leitura autorizada, bloqueio cruzado e `anon` conforme esperado. |
| Transferência D1 → Supabase | **Parcial:** validada em schemas temporários do Supabase real (migrações 1–6, importação de 9 linhas, checksums/contagens/FKs, rejeição de FK órfã, rollback em duplicidade, schemas removidos) e em PGlite. **Não executada** no schema `public` porque o D1 remoto ainda não foi exportado. |
| Exportação do D1 remoto | **Preparada, não executada:** credenciais Cloudflare ausentes. Rota temporária `POST /api/admin/d1-export` protegida por `ORVYX_D1_EXPORT_TOKEN` (segredo já configurado em produção, valor em `.secrets/`, sem deploy) agora exporta 17 tabelas + `_migrations` em snapshot único (batch D1) e recusa tabelas ausentes/desconhecidas; `ORVYX_DB_READ_ONLY=1` bloqueia gravações durante a janela. Falta autorização para o deploy temporário de produção. Artefato exato de rollback do deploy de 26/12 em `backups/rollback-production-20261226/freebuff-sites-build/` (`manifest.json` SHA-256 `469e0899a12d7fbe7ce790d48a4753ce26181fe1d441e687539347754714df90`; checksums em `SHA256SUMS.txt`). Procedimento em `docs/SUPABASE_SETUP.md` §12. Nenhum dado foi inventado; D1 permanece intacto como origem/rollback. |
| Produção e D1 | **Inalterados.** Produção continua em D1 (schema 4); corte para Supabase e desativação do D1 aguardam importação validada e autorização explícita. |
| Backups automáticos do Supabase | **Não presumidos.** O plano pode não incluir backup automático/PITR; use backup lógico independente (`npm run db:backup:supabase`) e/ou `pg_dump`. |

## Estado em 2026-12-28 (histórico)

| Item | Estado |
|---|---|
| Backup de código antes da migração Supabase | Comprovado: `backups/orvyx-pre-supabase-1798496803.tgz` (504 KB, 256 itens, `.git` incluído, `.env.local` e artefatos gerados excluídos). `gzip -t` e `tar -tzf` sem erro; SHA-256 `167643ec23b28b3a4cd4a2a275ae2a842546286e0e61bad97987ec0d20bec350`. |
| Backup de código da sincronização anterior | Preservado: `backups/orvyx-source-backup-2026-12-26-1798266298.tgz` (503 KB, SHA-256 `d8296c9946ef00dd29230274c9ec1b1037ca174d9be3cb3ef839428c5ccddfb1`). |
| Adaptador Supabase PostgreSQL e migrações 1–5 | Implementados e testados com PostgreSQL em memória (PGlite): preservação de dados v1→v5, RLS entre dois usuários, RLS negando escrita cruzada, cascata por FK. Schema PostgreSQL: **5**. |
| Exportação/importação verificável D1 → Supabase | Implementada em `scripts/export-d1.ts` e `scripts/migrate-d1-to-supabase.ts`; testada de ponta a ponta de SQLite para PostgreSQL/PGlite com contagens, checksums SHA-256, FKs, checagem de mesma titularidade, destino não vazio e rollback total em erro. |
| Projeto Supabase remoto | **Bloqueado.** O projeto conectado `hakdzosootiraspbjlfo` está com banco/auth/rest/storage `UNHEALTHY` (HTTP 544/timeout; apenas o pooler responde) e não há `SUPABASE_DB_URL` no ambiente. Nenhum schema foi aplicado nele; nenhuma migração remota, restauração ou desativação do D1 foi executada. |
| Backups automáticos do Supabase | **Não presumidos.** O plano gratuito pode não incluir backup automático/PITR; depende do plano contratado. Use backup lógico independente (`npm run db:backup:supabase`) e/ou `pg_dump`. |
| Exportação do D1 remoto | Continua pendente de credencial Cloudflare (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`) ou export fornecido pelo Freebuff Sites. O script `npm run db:export:d1 -- --source d1` está pronto para esse caminho (não testado contra a API Cloudflare real por ausência de credenciais). |

### Estratégia de backup e recuperação no Supabase

- **Frequência recomendada:** backup lógico independente diário (ou antes de cada migração/deploy) e retenção mínima de 7 cópias diárias + 4 semanais em local seguro, fora do repositório. Ajuste conforme o plano contratado e a criticidade dos dados.
- **Backup lógico independente (funciona em qualquer plano):**
  ```bash
  export SUPABASE_DB_URL='postgresql://...'   # somente no servidor, nunca no Git
  npm run db:backup:supabase -- --out backups/orvyx-supabase-AAAA-MM-DD.json
  sha256sum backups/orvyx-supabase-AAAA-MM-DD.json
  ```
  O JSON inclui todas as 17 tabelas de dados + `_migrations`, contagens e SHA-256 por tabela. Contém dados da aplicação (inclusive hashes de senha, código de recuperação e chaves de provedores criptografadas): guarde em local seguro, nunca no Git.
- **Backup com `pg_dump` (se disponível no ambiente):**
  ```bash
  pg_dump --format=custom --no-owner --no-privileges \
    --file=backups/orvyx-supabase-AAAA-MM-DD.dump "$SUPABASE_DB_URL"
  ```
  Verifique integridade com `pg_restore --list backups/...dump` e SHA-256 do arquivo.
- **Verificação de integridade do backup lógico:** `npm run db:migrate:supabase -- --input backups/arquivo.json` valida formato, contagens, checksums, FKs e titularidade antes de qualquer escrita.
- **Restauração (ambiente isolado primeiro):** crie um projeto/schema Supabase **vazio** de teste, aplique as migrações com `ORVYX_DB=supabase npm run db:migrate` e importe com `npm run db:migrate:supabase -- --input backups/arquivo.json --apply`. O import roda em transação única e faz ROLLBACK em qualquer divergência; depois rode `-- --verify-only` e os testes/smoke. Para desastre em produção, crie um projeto novo, restaure nele, valide e só então troque `SUPABASE_DB_URL`; nunca sobrescreva dados existentes sem autorização explícita.
- **Rollback de migração:** o D1 e o backup de código antigo permanecem intactos. Se o Supabase falhar, remova `ORVYX_DB=supabase`/`SUPABASE_DB_URL` e volte ao deploy que usa D1; dados gravados apenas no Supabase após a troca exigem restauração/export antes do rollback.

## Estado em 2026-12-26

| Item | Estado |
|---|---|
| Backup do código-fonte (workspace) | Comprovado: `backups/orvyx-source-backup-2026-12-26-1798266298.tgz` (503 KB, 258 itens, `.git` incluído, `.env.local` e artefatos gerados excluídos). `gzip -t` e `tar -tzf` sem erro; SHA-256 `d8296c9946ef00dd29230274c9ec1b1037ca174d9be3cb3ef839428c5ccddfb1`. O diretório `backups/` é ignorado pelo Git. |
| Backup SQLite local (`VACUUM INTO`) | Comprovado em 2026-12-25: arquivo de 304 KB, `PRAGMA integrity_check = ok`, 0 violações de chave estrangeira, contagens idênticas à origem em 14 tabelas. |
| Restauração local em ambiente isolado | Comprovada em 2026-12-25: cópia do backup aberta em arquivo separado com servidor em outra porta; login, projetos, conversas, memórias e cálculo `2 ** 10 = 1024` funcionaram; contagens conferidas contra a origem. |
| Migrações 1 a 4 | Testadas em `tests/migration.test.ts` (v1 → v4 preservando usuário, configurações, conversa, mensagem, memória, chave criptografada e modelo personalizado de outro provedor). Produção e preview estão em `schemaVersion: 4`. |
| Exportação do D1 remoto (preview e produção) | **Pendente.** O D1 pertence à infraestrutura do Freebuff Sites, sem acesso direto pelo workspace. Não há botão de exportação no painel do Sites (só visualização de tabelas). O caminho autorizado (endpoint autenticado no deployment ou suporte do Freebuff Sites) ainda não foi executado. |

### Deploy de produção de 2026-12-26

O deploy `audit-production-20261226-1` publicou a versão validada da auditoria final com `schemaVersion: 4`, smoke HTTP 40/40 e o mesmo `request_hash` do preview `audit-preview-20261226-1`. Motivos registrados: o deploy continha apenas código, o schema 4 já estava aplicado, o preview foi validado antes e foi criado backup do workspace antes do deploy. A exportação do D1 remoto continua pendente e não foi substituída por esse backup de código.

Enquanto não houver exportação do D1 comprovada:

- não restaure nada sobre produção;
- não aplique migrações destrutivas;
- não trate o backup do código ou o deploy como backup de dados.

## Backup do código-fonte (workspace)

O backup de código é feito fora do controle de versão (o diretório `backups/` é ignorado pelo Git) e exclui `.env.local`, `node_modules`, `.next`, `.open-next`, `.wrangler`, `freebuff-sites-build/`, `cache/` e `tsconfig.tsbuildinfo`:

```bash
tar --exclude='./.env.local' --exclude='./node_modules' --exclude='./.next' \
  --exclude='./.open-next' --exclude='./.wrangler' --exclude='./freebuff-sites-build' \
  --exclude='./cache' --exclude='./tsconfig.tsbuildinfo' \
  -czf backups/orvyx-source-backup-AAAA-MM-DD.tgz .
sha256sum backups/orvyx-source-backup-AAAA-MM-DD.tgz
gzip -t backups/orvyx-source-backup-AAAA-MM-DD.tgz
```

O arquivo contém código, testes, migrações, documentação, configurações não secretas e o histórico Git local (`.git`). Não contém `.env.local`, tokens, chaves privadas nem dados pessoais de produção.

## Backup local (SQLite)

```bash
ORVYX_DB=sqlite ORVYX_DB_PATH=./data/orvyx.db npm run db:backup -- --out backups/orvyx-AAAA-MM-DD.db
```

O script usa `VACUUM INTO`, então o arquivo é consistente mesmo com o banco em uso. Verifique sempre:

```bash
node - <<'EOF'
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("backups/orvyx-AAAA-MM-DD.db");
console.log(db.prepare("PRAGMA integrity_check").all());
console.log(db.prepare("PRAGMA foreign_key_check").all().length, "violações de FK");
EOF
```

## Teste de restauração local (isolado)

1. Copie o backup para um caminho separado (nunca sobre o banco de origem): `cp backups/orvyx-AAAA-MM-DD.db /tmp/orvyx-restore.db`.
2. Suba uma instância apontando para a cópia e com origem própria:
   ```bash
   ORVYX_DB=sqlite ORVYX_DB_PATH=/tmp/orvyx-restore.db ORVYX_ENCRYPTION_KEY=<chave-de-teste> ORVYX_APP_ORIGIN=http://127.0.0.1:3001 npx next start --hostname 127.0.0.1 --port 3001
   ```
3. Verifique `/api/health` (deve mostrar `schemaVersion: 4`), faça login com uma conta existente, confira conversas, projetos e memórias, e execute uma tarefa local (`calcule 2 ** 10`).
4. Compare as contagens por tabela entre a origem e a cópia antes de qualquer escrita nova.

## Exportação do D1 remoto (pendente)

Os bancos D1 de produção e preview ficam na conta Cloudflare do Freebuff Sites e não são acessíveis por token próprio nem pelo painel do Sites. Além da exportação, permanece recomendável obter um export antes de qualquer migração destrutiva.

Formas autorizadas a avaliar, sem credenciais no repositório:

1. endpoint autenticado no próprio deployment que gere um dump JSON/SQL (excluindo `_cf_KV`, que o D1 não permite ler) — implementado como `POST /api/admin/d1-export` com `ORVYX_D1_EXPORT_TOKEN`, retornando o mesmo formato verificável de `db:export:d1` (contagens + SHA-256 por tabela), seguido de importação validada;
2. chamado ao suporte do Freebuff Sites (`support@freebuff.com` ou Discord `#tickets` → General Support) com o link do projeto e o ambiente desejado;
3. migração do site para uma conta Cloudflare própria do responsável, com autorização explícita.

Depois de obter um export, verifique tamanho, SHA-256, integridade, contagens por tabela e tabelas esperadas (`users`, `sessions`, `user_settings`, `conversations`, `messages`, `projects`, `project_files`, `memories`, `intention_threads`, `intention_steps`, `agent_executions`, `tool_executions`, `providers`, `provider_metrics`, `routing_decisions`, `audit_logs`, `rate_limits`, `_migrations`). Teste a restauração em banco isolado antes de qualquer uso.

## Migração D1 → Supabase (procedimento completo)

1. **Exportar a origem:** `npm run db:export:d1 -- --source d1 --out backups/orvyx-d1-export.json` (API Cloudflare, requer token/account/database ID) ou `--source sqlite --db-path <arquivo>` para uma cópia local. O JSON preserva chaves/IDs, contagens e SHA-256 por tabela.
2. **Validar a exportação:** o script recusa export inválido, checksum divergente ou FK quebrada; execute `--verify-only` depois da importação.
3. **Converter tipos:** o adaptador PostgreSQL recebe os mesmos tipos lógicos (TEXT/INTEGER/DOUBLE PRECISION) e normaliza booleanos 0/1, `null` e JSON; timestamps permanecem TEXT ISO para manter o contrato da aplicação.
4. **Preparar o destino de teste:** projeto Supabase **vazio e saudável**, migrações 1–6 aplicadas (`ORVYX_DB=supabase npm run db:migrate`).
5. **Simular:** `npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json` (não escreve).
6. **Importar:** `npm run db:migrate:supabase -- --input backups/orvyx-d1-export.json --apply` — uma transação, ordem de FKs, `INSERT` simples que falha em duplicidade, nunca apaga dados existentes (destino precisa estar vazio).
7. **Comparar contagens e integridade:** o script compara contagens e checksums de todas as 17 tabelas, valida FKs, titularidade entre usuários e faz ROLLBACK total em qualquer erro. Rode `-- --verify-only` para conferir de novo.
8. **Validar a aplicação:** rode a suíte, smoke HTTP e fluxos reais no ambiente de teste apontando para o Supabase.
9. **Preparar rollback:** mantenha o D1 e o backup de código; o rollback de emergência é remover `ORVYX_DB=supabase`/`SUPABASE_DB_URL` e voltar ao deploy anterior.
10. **Transição de produção:** só depois de tudo validado e com autorização explícita, configurar `SUPABASE_DB_URL` em produção, publicar, conferir `/api/health` (`Supabase PostgreSQL`, schema 6) e só então planejar a retirada do D1. **Nesta data a transição estava bloqueada**; ver o estado de 2026-12-29 acima. O D1 não foi alterado nem apagado.

## Migrações

- `_migrations` registra as versões aplicadas; `ensureMigrated()` aplica cada versão pendente em lote (`D1 batch` é atômico; PostgreSQL usa uma transação com ROLLBACK em erro).
- PostgreSQL/Supabase: migrações 1–4 equivalentes ao SQLite/D1 (tipos TEXT/INTEGER/DOUBLE PRECISION e `ADD COLUMN IF NOT EXISTS`) e migração 5 `supabase_row_level_security` (RLS e políticas `auth.uid()`); arquivos em `supabase/migrations/` gerados por `npm run db:supabase:sql`.
- Migração 1: 15 tabelas de dados + `_migrations`.
- Migração 2: `ALTER TABLE user_settings ADD COLUMN routing_strategy` + `provider_metrics` + `routing_decisions` (aditiva; não altera dados existentes).
- Migração 3: atualiza `providers.model` de `gemini-2.5-flash` para `gemini-3.5-flash-lite` no provedor Gemini.
- Migração 4: adiciona `providers.last_error_kind` e atualiza `providers.model` de `llama-3.3-70b-versatile` para `openai/gpt-oss-120b` no provedor Groq, limpando o último teste. Modelos personalizados de outros provedores são preservados.
- Antes de qualquer migração futura: gerar e validar backup do banco. Rollback não é automático; a recuperação usa o backup exportado.
