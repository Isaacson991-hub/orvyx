# Continuidade do desenvolvimento

Quatro arquivos na raiz mantêm o contexto entre sessões:

| Arquivo | Conteúdo |
|---|---|
| `DEVELOPMENT_STATE.md` | Estado atual: arquitetura, funcionalidades implementadas, verificações, deploy e pendências. |
| `DEVELOPMENT_LOG.md` | Registro cronológico de decisões, problemas encontrados e correções. |
| `DEVELOPMENT_ROADMAP.md` | Fases do projeto, concluídas e futuras, com critérios. |
| `NEXT_ACTION.md` | Próxima ação concreta, comandos e critérios de conclusão. |

## Como retomar

1. Leia `DEVELOPMENT_STATE.md` e `NEXT_ACTION.md`.
2. Rode `npm ci` se `node_modules` não existir (checkpoints não preservam dependências).
3. Rode `npm run typecheck`, `npm test` e `npm run build` para confirmar a base.
4. Siga a próxima ação descrita.

## Regras que não devem ser quebradas

- **Independência:** nada de código, banco ou configuração de projetos anteriores (EIDRA). Todo o código foi escrito do zero.
- **Sem simulação de LLM:** o motor local é determinístico e declara limitações. Provedores externos são opcionais e identificados.
- **Nenhuma etapa conclui sem prova:** Fios de Intenção só marcam etapa como concluída com resultado de agente não vazio; aprovação humana é obrigatória para `project.create`, `project.archive` e `memory.delete`.
- **Versões de produção:** Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 em 100.000 iterações. Alterações exigem novo teste no runtime Workers publicado.
- **Sem segredos no repositório:** `.env`, `.secrets/`, `data/`, `freebuff-sites-build/` e `freebuff.wrangler.jsonc` são ignorados.
- **Publicação só com confirmação:** `sites inspect` com `published: true` e teste de fumaça na URL pública.

## Estado do deploy

- Produção publicada: https://orvyx-b20gfr.freebuff.site
- Preview: https://orvyx-b20gfr-preview.freebuff.site
- Repositório: https://github.com/Isaacson991-hub/orvyx — branch `main`, 161 arquivos verificados contra o commit local; CI aprovada.
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`

## Registro de verificação (2026-12-22)

- `npm run typecheck`: exit 0.
- `npx eslint .`: 0 erros, 17 avisos.
- `npm test`: 6 arquivos, 45 testes, todos aprovados.
- `npm run build`: exit 0.
- Scripts `db:migrate`, `admin:create` e `db:backup`: executados com sucesso em banco temporário.
- `wrangler dev` (D1 local + segredo): 33/33 verificações do teste de fumaça.
- Preview público: `/api/health` 200 (D1, schema 1); 33/33 verificações.
- Produção pública: `/api/health` 200 (D1, schema 1); landing/login 200; 33/33 verificações; `published: true`; D1 `DB` e `ORVYX_ENCRYPTION_KEY` presentes.
- Repositório remoto: árvore `main` sem truncamento, 161 blobs com caminhos e SHAs idênticos ao commit local; CI do GitHub Actions aprovada.
