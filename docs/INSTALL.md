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
| `ORVYX_DB` | não | `sqlite` força o adaptador local mesmo quando D1 está disponível. |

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
| `npm run db:migrate` | Aplica migrações e lista o estado e as tabelas. |
| `npm run db:backup -- --out backups/arquivo.db` | Backup consistente do SQLite via `VACUUM INTO`. |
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

- Migrações ficam em `database/migrations.ts` e são versionadas em código (versão atual: 4). Para adicionar uma migração, acrescente um objeto `{ version, name, statements }` à lista; o Next aplica na próxima inicialização.
- Backup local: `npm run db:backup`. O arquivo gerado contém dados da aplicação (inclusive chaves de provedores criptografadas); guarde-o em local seguro.
- Em produção o banco é D1 gerenciado pelo Freebuff Sites e não há exportação direta pelo workspace; `db:backup` é apenas para SQLite local. O procedimento e as limitações estão em [BACKUP.md](BACKUP.md).

## Solução de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| `node:sqlite indisponível` | Node anterior a 22.5 | Atualize o Node. |
| `ENCRYPTION_UNAVAILABLE` ao salvar provedor | `ORVYX_ENCRYPTION_KEY` ausente | Defina a variável e reinicie, ou use apenas o modo local. |
| `Já existe uma conta com este e-mail` | Cadastro duplicado | Use outro e-mail ou faça login. |
| Cadastro com 500 apenas em produção Cloudflare | PBKDF2 acima de 100.000 iterações | O valor é fixado em `lib/password.ts` e coberto por teste; não aumente. |
| Build do Worker morto com código 137 | Pouca memória no ambiente de build | Encerre servidores locais (`wrangler dev`, `next dev`) antes de preparar o Worker. |
