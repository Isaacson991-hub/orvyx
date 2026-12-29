# Publicação

A ORVYX é publicada no **Freebuff Sites** (Cloudflare Workers) com **OpenNext**. O destino principal de persistência é **Supabase PostgreSQL**. O **Cloudflare D1** não é mais fallback automático: só é acessado com `ORVYX_DB=d1` explícito durante a transição autorizada e pela rota temporária de exportação, até a migração ser validada em produção e o D1 ser desativado com autorização explícita.

- Produção: https://orvyx-b20gfr.freebuff.site (publicada)
- Preview: https://orvyx-b20gfr-preview.freebuff.site
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`

## Versões que funcionam juntas

| Componente | Versão | Motivo |
|---|---|---|
| Next.js | **16.4.6 (fixo, sem `^`)** | Next 16.5 com OpenNext 1.20.x gera Worker que falha em produção com `ReferenceError: e is not defined` em `load-manifest.external.js`. |
| React | 19.3.1 | Compatível com Next 16.4.6. |
| `@opennextjs/cloudflare` | 1.20.12 | Versão instalada e exigida pela preparação do Freebuff Sites. |
| `wrangler` | 4.148.0 | Indicado pela preparação do Freebuff Sites. |
| PBKDF2 | 100.000 iterações | Runtime de produção da Cloudflare rejeita acima de 100.000; `wrangler dev` local não aplica o limite. |

O `package.json` fixa `next` em `16.4.6` e `eslint-config-next` em `16.4.6`. Não use `^` nesses campos. O teste `tests/auth.test.ts` falha se `PBKDF2_ITERATIONS` sair de 100.000.

## Preparação

```bash
npm ci
npm run typecheck && npm test && npm run build
```

No chat com acesso ao Freebuff Sites:

1. `sites_setup { action: "prepare_next", siteId, projectDirectory: "." }` — instala/verifica o adaptador, gera `freebuff.open-next.config.ts`, `freebuff.wrangler.jsonc`, `freebuff-sites-build/` e o manifesto `freebuff-sites-build/manifest.json`.
2. `sites_setup { action: "add_storage", siteId, environment: "preview"|"production", kind: "d1", name: "DB", requestId }` — cria o D1 de cada ambiente e adiciona o binding `DB`.
3. Faça deploy primeiro; só depois configure segredos de produção.

Se o build do Worker morrer com código 137, encerre servidores locais (`wrangler dev`, `next dev`) antes de repetir: o ambiente tem 4 GB de memória.

## Segredos

| Nome | Obrigatório | Efeito |
|---|---|---|
| `ORVYX_ENCRYPTION_KEY` | recomendado | Permite salvar chaves de provedores externos com AES-256-GCM. Sem ele, o modo local funciona, mas salvar chave retorna 503 `ENCRYPTION_UNAVAILABLE`. |
| `SUPABASE_DB_URL` | para Supabase | Connection string do pooler PostgreSQL do Supabase. **Somente servidor**; nunca `NEXT_PUBLIC_*` ou frontend. Em produção sem ela a aplicação falha fechado (`SUPABASE_DB_URL_MISSING`), sem fallback para D1/SQLite. TLS é verificado com a raiz pública Supabase Root 2021 CA embutida no código. |
| `SUPABASE_CA_CERT` | não | Âncora TLS alternativa em PEM (texto). |
| `ORVYX_DB` | não | `supabase` exige PostgreSQL (falha clara sem `SUPABASE_DB_URL`); vazio/auto usa Supabase quando configurado e falha fechado em produção sem ele; `sqlite` é só local/testes (bloqueado em produção); `d1` é modo explícito temporário de transição/exportação. |
| `ORVYX_D1_EXPORT_TOKEN` | temporário | Token forte (>= 24 caracteres) para `POST /api/admin/d1-export`; sem ele a rota responde 404. Já configurado em produção (2026-12-29), sem deploy publicado. Sobrescrever com vazio + novo deploy para desativar. |
| `ORVYX_DB_READ_ONLY` | temporário | `1` bloqueia todas as gravações (`DATABASE_READ_ONLY`, HTTP 503) mantendo leituras, `/api/health` e a exportação. Usar com `ORVYX_DB=d1` na janela de exportação; remover antes do corte. |
| `SUPABASE_DB_POOL_MAX` | não | Pool máximo por instância (padrão 3; 1–10). |
| `SUPABASE_DB_SSL_REJECT_UNAUTHORIZED` | não | `0` apenas para teste local controlado; o padrão verifica o certificado TLS. |

Configure com `sites_setup { action: "set_secret", siteId, environment, name: "ORVYX_ENCRYPTION_KEY", valueFile, requestId }`, usando um arquivo fora do Git (por exemplo em `.secrets/`, que é ignorado). Nunca mostre o valor em chat, log ou commit. Depois de definir o segredo, faça um novo deploy do ambiente para aplicá-lo.

Os segredos de preview e produção são separados. Produção exige um deploy prévio antes de aceitar segredos.

## Teste local no runtime Workers

```bash
npx wrangler dev --config freebuff.wrangler.jsonc --port 8787 --ip 127.0.0.1 \
  --var ORVYX_ENCRYPTION_KEY:chave-apenas-de-teste-local
BASE_URL=http://127.0.0.1:8787 node scripts/smoke-http.mjs
```

O `/api/health` informa o motor ativo: `"database":"Cloudflare D1"` com `"schemaVersion":4` somente no modo explícito `ORVYX_DB=d1`, ou `"database":"Supabase PostgreSQL"` com `"schemaVersion":6` quando `SUPABASE_DB_URL` está configurado. Sem Supabase em produção, `/api/health` responde 503 e a API falha fechado. As migrações são aplicadas na primeira requisição (no PostgreSQL em transação única).

## Deploy e publicação

1. Preview: `sites { action: "deploy", siteId, environment: "preview", manifestPath: "freebuff-sites-build/manifest.json", requestId }`.
2. Valide `https://orvyx-b20gfr-preview.freebuff.site/api/health`, a landing e `BASE_URL=https://orvyx-b20gfr-preview.freebuff.site node scripts/smoke-http.mjs`.
3. Produção: `deploy` com `environment: "production"`; configure o segredo; faça novo `deploy` para aplicar o segredo.
4. Publique: `sites { action: "set_published", siteId, environment: "production", published: true, requestId }`.
5. Confirme com `sites { action: "inspect", siteId, environment: "production" }` que `published` é `true` e que `DB` e `ORVYX_ENCRYPTION_KEY` estão vinculados.
6. Rode o teste de fumaça contra `https://orvyx-b20gfr.freebuff.site`.

Cada operação de deploy, segredo e publicação deve usar um `requestId` novo. Para repetir uma operação que falhou de forma incerta, reutilize o mesmo `requestId`.

## Transição para Supabase (estado em 2026-12-29)

- O projeto Supabase `hakdzosootiraspbjlfo` está acessível e a conexão PostgreSQL real foi validada (PostgreSQL 17.12, TLS verificado, schema **6** com migrações 1–6, RLS ativa, 18 tabelas). O schema público está aplicado e sem dados de aplicação; backups lógico pré/pós-migração foram gerados.
- `SUPABASE_DB_URL` e `ORVYX_DB=supabase` estão configurados nos segredos do servidor; nenhuma configuração de produção foi alterada e produção continua no D1 com schema 4.
- **Preparo (2026-12-29):** a exportação segura está pronta no código (snapshot único em batch D1, recusa de tabelas ausentes/desconhecidas, modo somente leitura `ORVYX_DB_READ_ONLY=1`, rota protegida) e o segredo `ORVYX_D1_EXPORT_TOKEN` está definido em produção. O artefato exato de rollback do deploy de 26/12 está em `backups/rollback-production-20261226/freebuff-sites-build/manifest.json`. Procedimento completo, restauração e comandos de validação estão em `docs/SUPABASE_SETUP.md` §12. **Ainda não publicado:** aguarda autorização explícita de deploy temporário. Ver `docs/SUPABASE_SETUP.md`.
- Para concluir: (1) exportar o D1; (2) rodar `npm run db:migrate:supabase -- --input <export> --apply` em banco vazio de teste e `--verify-only`; (3) validar a aplicação contra o banco; (4) só então publicar com `ORVYX_DB=supabase` e confirmar `/api/health` (`Supabase PostgreSQL`, schema 6); (5) manter o D1 intacto como rollback e só desativá-lo com autorização explícita. Rollback imediato: remover `ORVYX_DB=supabase`/`SUPABASE_DB_URL` e voltar ao deploy que usa D1.
- Backups: o plano gratuito do Supabase não garante backup automático/PITR; use `npm run db:backup:supabase` e/ou `pg_dump` conforme `docs/BACKUP.md`. Não presuma que backups automáticos estão disponíveis no plano contratado.

## Verificação realizada em 2026-12-26

- Preview `audit-preview-20261226-1`: `/api/health` 200 com D1 e `schemaVersion: 4`; smoke HTTP **40/40**; testes reais de Gemini, Groq e OpenRouter e verificação de prefixo `models/` aprovados.
- Produção `audit-production-20261226-1`: `/api/health` 200 com D1 e `schemaVersion: 4`; smoke HTTP **40/40**; mesmo `request_hash` do preview. Deploy feito apenas com código; schema 4 já estava aplicado. Backup/exportação do D1 remoto continua pendente (ver `docs/BACKUP.md`).

## Verificação realizada em 2026-12-22

- `wrangler dev` local (D1 local, com segredo): 33/33 verificações do teste de fumaça.
- Preview: `/api/health` 200 com D1 e schema 1; 33/33 verificações.
- Produção: `/api/health` 200 com D1 e schema 1; landing e login 200; 33/33 verificações; `published: true` confirmado por `sites inspect`; binding `DB` (D1) e segredo `ORVYX_ENCRYPTION_KEY` presentes.

## Observações operacionais

- `freebuff.wrangler.jsonc`, `freebuff.open-next.config.ts` e `freebuff-sites-build/` são gerados pela preparação do Freebuff Sites e ignorados pelo Git. Não edite manualmente.
- `data/` e `freebuff-sites-build/` não entram no repositório.
- O plano gratuito do Freebuff Sites aplica cotas de requisições, CPU, D1 e R2; acompanhe em Sites → uso.
