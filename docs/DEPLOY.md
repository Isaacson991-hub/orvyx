# Publicação

A ORVYX é publicada no **Freebuff Sites** (Cloudflare Workers) com **OpenNext** e **D1**.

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

Configure com `sites_setup { action: "set_secret", siteId, environment, name: "ORVYX_ENCRYPTION_KEY", valueFile, requestId }`, usando um arquivo fora do Git (por exemplo em `.secrets/`, que é ignorado). Nunca mostre o valor em chat, log ou commit. Depois de definir o segredo, faça um novo deploy do ambiente para aplicá-lo.

Os segredos de preview e produção são separados. Produção exige um deploy prévio antes de aceitar segredos.

## Teste local no runtime Workers

```bash
npx wrangler dev --config freebuff.wrangler.jsonc --port 8787 --ip 127.0.0.1 \
  --var ORVYX_ENCRYPTION_KEY:chave-apenas-de-teste-local
BASE_URL=http://127.0.0.1:8787 node scripts/smoke-http.mjs
```

O `/api/health` deve informar `"database":"Cloudflare D1"` e `"schemaVersion":4`. As migrações são aplicadas na primeira requisição, também no D1.

## Deploy e publicação

1. Preview: `sites { action: "deploy", siteId, environment: "preview", manifestPath: "freebuff-sites-build/manifest.json", requestId }`.
2. Valide `https://orvyx-b20gfr-preview.freebuff.site/api/health`, a landing e `BASE_URL=https://orvyx-b20gfr-preview.freebuff.site node scripts/smoke-http.mjs`.
3. Produção: `deploy` com `environment: "production"`; configure o segredo; faça novo `deploy` para aplicar o segredo.
4. Publique: `sites { action: "set_published", siteId, environment: "production", published: true, requestId }`.
5. Confirme com `sites { action: "inspect", siteId, environment: "production" }` que `published` é `true` e que `DB` e `ORVYX_ENCRYPTION_KEY` estão vinculados.
6. Rode o teste de fumaça contra `https://orvyx-b20gfr.freebuff.site`.

Cada operação de deploy, segredo e publicação deve usar um `requestId` novo. Para repetir uma operação que falhou de forma incerta, reutilize o mesmo `requestId`.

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
