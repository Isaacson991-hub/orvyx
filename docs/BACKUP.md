# Backup, restauração e migrações

Este documento descreve o procedimento real de backup e restauração da ORVYX, o que foi comprovado e o que ainda depende de credencial externa.

## Estado em 2026-12-25

| Item | Estado |
|---|---|
| Backup SQLite local (`VACUUM INTO`) | Comprovado nesta sessão: arquivo de 304 KB, `PRAGMA integrity_check = ok`, 0 violações de chave estrangeira, contagens idênticas à origem em 14 tabelas. |
| Restauração local em ambiente isolado | Comprovada: cópia do backup aberta em `:memory:`/arquivo separado com servidor em outra porta; login, projetos, conversas, memórias e cálculo `2 ** 10 = 1024` funcionaram; contagens conferidas contra a origem. |
| Migração 2 (aditiva) | Testada em `tests/migration.test.ts` (v1 → v2 preservando usuário, configurações, conversa, mensagem, provedor e memória) e validada com dados pré-migração no D1 de preview. Produção já está em `schemaVersion: 2`. |
| Exportação do D1 remoto (preview e produção) | **Pendente.** Não há credencial Cloudflare/wrangler no workspace (`wrangler whoami` → não autenticado). O deploy de produção de novas versões ficou bloqueado por esse critério. |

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
3. Verifique `/api/health` (deve mostrar `schemaVersion: 2`), faça login com uma conta existente, confira conversas, projetos e memórias, e execute uma tarefa local (`calcule 2 ** 10`).
4. Compare as contagens por tabela entre a origem e a cópia antes de qualquer escrita nova.

## Backup do D1 remoto (procedimento; requer credencial Cloudflare)

Bancos configurados no Freebuff Sites (conta Cloudflare `6e5a40dd9362fb315de7ecbaad2ca12b`):

| Ambiente | database_id D1 | Nome do recurso |
|---|---|---|
| Produção (`orvyx-b20gfr.freebuff.site`) | `b9988225-a061-41a9-9fd9-24b7a2e6b482` | `site-45be48d184044405b014ceb02345d6f1` |
| Preview (`orvyx-b20gfr-preview.freebuff.site`) | `a448f92a-7e65-4d83-a9db-c30c99e53e85` | `site-c33846b5f69b4d7fa053f74a43896cfc` |

Com um token Cloudflare autorizado com permissão de leitura/exportação de D1:

```bash
export CLOUDFLARE_API_TOKEN=...        # nunca commitar; salvar em Settings → Project secrets
export CLOUDFLARE_ACCOUNT_ID=6e5a40dd9362fb315de7ecbaad2ca12b
npx wrangler d1 export b9988225-a061-41a9-9fd9-24b7a2e6b482 --remote --output backups/d1-prod-AAAA-MM-DD.sql
npx wrangler d1 export a448f92a-7e65-4d83-a9db-c30c99e53e85 --remote --output backups/d1-preview-AAAA-MM-DD.sql
```

Alternativa sem CLI: painel Cloudflare → Workers & Pages → D1 → banco do ambiente → aba de exportação/backup (SQL).

Verifique o arquivo exportado (tabelas esperadas: `users`, `sessions`, `user_settings`, `conversations`, `messages`, `projects`, `project_files`, `memories`, `intention_threads`, `intention_steps`, `agent_executions`, `tool_executions`, `providers`, `provider_metrics`, `routing_decisions`, `audit_logs`, `rate_limits`, `_migrations`).

## Teste de restauração do D1 (isolado)

Nunca restaure diretamente sobre produção.

1. Crie um banco D1 de teste isolado: `npx wrangler d1 create orvyx-restore-test`.
2. Carregue o SQL exportado nesse banco de teste, de preferência local (`--local`, que cria um SQLite em `.wrangler/state`) ou remoto apenas no banco de teste.
3. Rode o teste de fumaça ou consultas de contagem no banco restaurado e compare com o arquivo de origem.
4. Só depois de o backup existir e a restauração ter sido conferida, avalie uma migração ou um deploy em produção.

## Migrações

- `_migrations` registra as versões aplicadas; `ensureMigrated()` aplica cada versão pendente em lote (`D1 batch` é atômico).
- Migração 1: 15 tabelas de dados + `_migrations`.
- Migração 2: `ALTER TABLE user_settings ADD COLUMN routing_strategy` + `provider_metrics` + `routing_decisions` (aditiva; não altera dados existentes).
- Antes de qualquer migração futura: gerar e validar backup do D1 remoto conforme acima. Rollback não é automático; a recuperação usa o backup exportado.
