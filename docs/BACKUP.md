# Backup, restauração e migrações

Este documento registra apenas procedimentos efetivamente testados na ORVYX.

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

1. endpoint autenticado no próprio deployment que gere um dump SQL (excluindo `_cf_KV`, que o D1 não permite ler), seguido de importação com Wrangler em banco isolado;
2. chamado ao suporte do Freebuff Sites (`support@freebuff.com` ou Discord `#tickets` → General Support) com o link do projeto e o ambiente desejado;
3. migração do site para uma conta Cloudflare própria do responsável, com autorização explícita.

Depois de obter um export, verifique tamanho, SHA-256, integridade, contagens por tabela e tabelas esperadas (`users`, `sessions`, `user_settings`, `conversations`, `messages`, `projects`, `project_files`, `memories`, `intention_threads`, `intention_steps`, `agent_executions`, `tool_executions`, `providers`, `provider_metrics`, `routing_decisions`, `audit_logs`, `rate_limits`, `_migrations`). Teste a restauração em banco isolado antes de qualquer uso.

## Migrações

- `_migrations` registra as versões aplicadas; `ensureMigrated()` aplica cada versão pendente em lote (`D1 batch` é atômico).
- Migração 1: 15 tabelas de dados + `_migrations`.
- Migração 2: `ALTER TABLE user_settings ADD COLUMN routing_strategy` + `provider_metrics` + `routing_decisions` (aditiva; não altera dados existentes).
- Migração 3: atualiza `providers.model` de `gemini-2.5-flash` para `gemini-3.5-flash-lite` no provedor Gemini.
- Migração 4: adiciona `providers.last_error_kind` e atualiza `providers.model` de `llama-3.3-70b-versatile` para `openai/gpt-oss-120b` no provedor Groq, limpando o último teste. Modelos personalizados de outros provedores são preservados.
- Antes de qualquer migração futura: gerar e validar backup do banco. Rollback não é automático; a recuperação usa o backup exportado.
