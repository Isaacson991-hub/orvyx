# Instalação e operação local

## Requisitos

- Node.js 22.5 ou superior (desenvolvido e verificado com Node 24.22.1).
- npm (usa `package-lock.json`).
- Nenhum banco externo, chave de API ou serviço de e-mail é necessário para o modo local.

## Instalação

```bash
npm ci
cp .env.example .env
npm run db:migrate
npm run dev
```

Acesse `http://localhost:3000`. O banco padrão fica em `./data/orvyx.db` (ignorado pelo Git). As migrações também rodam automaticamente na primeira requisição.

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `ORVYX_DB_PATH` | não | Caminho do SQLite local. Padrão: `./data/orvyx.db`. Use `:memory:` em testes. |
| `ORVYX_ENCRYPTION_KEY` | não | Chave usada para criptografar chaves de provedores com AES-256-GCM. Sem ela, o modo local funciona, mas salvar chave externa retorna 503 `ENCRYPTION_UNAVAILABLE`. Gere com `openssl rand -base64 32`. |
| `ORVYX_BOOTSTRAP_ADMIN_EMAIL` | não | Se definido, o cadastro com esse e-mail recebe papel `admin`. Remova depois de usar. |
| `ORVYX_APP_ORIGIN` | não | Origem pública canônica (ex.: `https://orvyx.exemplo.com`) usada na validação de mesma origem. |
| `ORVYX_DB` | não | `sqlite` força o SQLite local; `supabase` exige `SUPABASE_DB_URL` e falha claramente se faltar; `d1` usa o fallback legado. Vazio/auto: Supabase se `SUPABASE_DB_URL` existir, senão D1 no runtime Cloudflare, senão SQLite. |
| `SUPABASE_DB_URL` | para Supabase | Connection string do PostgreSQL do Supabase (pooler Supavisor), **somente no servidor**. Ex.: `postgresql://postgres.<ref>:<senha>@aws-0-<região>.pooler.supabase.com:6543/postgres?sslmode=require`. Nunca use `NEXT_PUBLIC_*`, nunca comite. Sem ela, o modo local/D1 continua funcionando. |
| `SUPABASE_DB_POOL_MAX` | não | Tamanho máximo do pool PostgreSQL por instância (padrão 3; limitado a 1–10). |
| `SUPABASE_DB_SSL_REJECT_UNAUTHORIZED` | não | `0` desativa a verificação TLS **apenas para teste local controlado**; o padrão é verificar o certificado. |

Não comite `.env`. Segredos de produção ficam nas configurações de segredos do provedor de hospedagem.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento em `0.0.0.0:3000`. |
| `npm run build` | Build de produção do Next.js. |
| `npm run start` | Sobe o build de produção em `0.0.0.0:3000`. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | `eslint .` (ignora artefatos gerados de build e Freebuff). |
| `npm test` | Vitest, arquivos em `tests/**/*.test.ts`, banco em memória. |
| `npm run test:watch` | Vitest em modo watch. |
| `npm run admin:create -- --email ... --name ... --password ...` | Cria ou promove um administrador, com hash PBKDF2 e auditoria. |
| `npm run db:migrate` | Aplica migrações do motor ativo e lista estado e tabelas (Postgres 1–6 ou SQLite/D1 1–4). |
| `npm run db:backup -- --out backups/arquivo.db` | Backup consistente do SQLite via `VACUUM INTO`. |
| `npm run db:supabase:sql` | Gera `supabase/migrations/0001..0005*.sql` a partir de `database/postgres-migrations.ts`. |
| `npm run db:export:d1 -- --source sqlite --db-path ./data/orvyx.db --out backups/export.json` | Exporta todas as tabelas com contagens e SHA-256 por tabela (SQLite local testado; `--source d1` usa a API Cloudflare com `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_D1_DATABASE_ID`). |
| `npm run db:migrate:supabase -- --input backups/export.json` | Simula a importação (sem escrever). `--apply` importa em banco Supabase vazio em transação única; `--verify-only` confere contagens, checksums e FKs. |
| `npm run db:backup:supabase` | Backup lógico independente do Supabase em JSON com SHA-256 por tabela. |
| `npm run icons` | Regera os PNGs e ícones a partir dos SVGs com `sharp`. |
| `node scripts/smoke-http.mjs` | Teste de fumaça HTTP contra `BASE_URL` (padrão `http://127.0.0.1:3000`). |

## Teste de fumaça HTTP

O script cria duas contas temporárias com e-mails únicos, chave de provedor fictícia e verifica 40 condições: 401 sem sessão, cadastro, cookie `HttpOnly`, CSRF por origem cruzada, matemática local, memória, fio com aprovação, projeto e arquivo, agentes, ferramentas, provedores, roteamento no chat, `/api/routing`, persistência do histórico com metadados, estratégia salva/recarregada, Local First, isolamento entre as duas contas, logout e login.

```bash
# app local em execução
node scripts/smoke-http.mjs

# preview ou produção
BASE_URL=https://orvyx-b20gfr-preview.freebuff.site node scripts/smoke-http.mjs
```

Em ambientes sem `ORVYX_ENCRYPTION_KEY`, as três verificações de chave de provedor falham com 503 — comportamento esperado. O script requer que o ambiente tenha a chave configurada para passar por completo.

## Banco de dados

- SQLite/D1: migrações em `database/migrations.ts` (versão atual 4; `_migrations`). PostgreSQL/Supabase: migrações em `database/postgres-migrations.ts` e `supabase/migrations/` (versão atual 6; inclui RLS e privilégios mínimos). O Next aplica migrações pendentes na primeira requisição; `npm run db:migrate` mostra o estado.
- Para adicionar uma migração, acrescente `{ version, name, statements }` à lista correta e, no caso PostgreSQL, rode `npm run db:supabase:sql` para regenerar os arquivos SQL.
- Backup local: `npm run db:backup` (somente SQLite). Supabase: `npm run db:backup:supabase` ou `pg_dump` com `SUPABASE_DB_URL`; o procedimento de restauração está em [BACKUP.md](BACKUP.md).
- Em produção o banco legado é D1 gerenciado pelo Freebuff Sites e não há exportação direta pelo workspace; o novo destino é Supabase PostgreSQL. A troca de motor exige `SUPABASE_DB_URL` em segredo do servidor e validação em banco de teste antes de desativar o D1.

### Migrar D1 → Supabase (procedimento resumido)

1. Exporte a origem: `npm run db:export:d1 -- --source d1 --out backups/d1-export.json` (ou `--source sqlite` para uma cópia local).
2. Em um projeto Supabase de **teste** vazio e saudável, exporte `SUPABASE_DB_URL` e rode `npm run db:migrate` para aplicar as migrações 1–6.
3. Simule e importe: `npm run db:migrate:supabase -- --input backups/d1-export.json` e depois `-- --apply`; o script valida contagens, checksums e FKs e faz ROLLBACK em qualquer erro.
4. Rode `--verify-only` e os testes da aplicação apontando para o banco de teste; só então planeje a transição de produção. Não apague nem desative o D1 antes disso.

## Solução de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| `node:sqlite indisponível` | Node anterior a 22.5 | Atualize o Node. |
| `ENCRYPTION_UNAVAILABLE` ao salvar provedor | `ORVYX_ENCRYPTION_KEY` ausente | Defina a variável e reinicie, ou use apenas o modo local. |
| `Já existe uma conta com este e-mail` | Cadastro duplicado | Use outro e-mail ou faça login. |
| `DATABASE_NOT_CONFIGURED` / `SUPABASE_DB_URL_MISSING` | `ORVYX_DB=supabase` sem `SUPABASE_DB_URL` | Defina o segredo no servidor ou remova `ORVYX_DB=supabase` para usar SQLite/D1. |
| `DATABASE_UNAVAILABLE` (503) | Pooler/banco Supabase inacessível, timeout ou TLS inválido | Verifique saúde do projeto Supabase, firewall/SSL e `SUPABASE_DB_URL`; o erro não expõe credenciais. |
| Cadastro com 500 apenas em produção Cloudflare | PBKDF2 acima de 100.000 iterações | O valor é fixado em `lib/password.ts` e coberto por teste; não aumente. |
| Build do Worker morto com código 137 | Pouca memória no ambiente de build | Encerre servidores locais (`wrangler dev`, `next dev`) antes de preparar o Worker. |
