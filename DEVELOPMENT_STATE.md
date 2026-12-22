# ORVYX — DEVELOPMENT_STATE

Atualizado em: 2026-12-22 (UTC)

## Objetivo geral

Construir a ORVYX, uma plataforma de inteligência artificial autônoma, local-first e modular, com identidade, código, banco, repositório e publicação próprios. O produto funciona sem chaves de API e sem internet no modo local.

## Regra de independência

Nenhum arquivo, código, banco, histórico ou configuração da EIDRA ou de projetos anteriores foi acessado, clonado ou reutilizado. Todo o código foi escrito do zero nesta sessão.

## Estado atual

**Concluído e verificado:** backend, interface, PWA, testes, documentação, scripts, build, runtime Workers, preview e produção publicados, código enviado ao GitHub e verificado (161 arquivos idênticos ao commit local, CI aprovada).

- **Produção:** https://orvyx-b20gfr.freebuff.site — `published: true` confirmado por `sites inspect`.
- **Preview:** https://orvyx-b20gfr-preview.freebuff.site.
- **Repositório:** https://github.com/Isaacson991-hub/orvyx (branch `main`).
- **Site ID:** `9f65b92f-102b-4d86-bcbc-49e07518df73`.

## Arquitetura

- **Interface:** Next.js 16.4.6 (App Router), React 19.3.1, TypeScript 6.0.3, Tailwind CSS 4.3.5, mobile-first, PWA.
- **API:** route handlers REST em `app/api/**`, respostas `{ ok, data | error }`, `no-store`.
- **Núcleo:** `core/` — motor local determinístico, matemática segura, CSV/JSON, análise estática, documentos, planejamento.
- **Agentes:** `agents/` — nove agentes funcionais com ferramentas restritas e registro de execuções.
- **Memória:** `memory/` — curto prazo, longo prazo e operacional no banco, isoladas por usuário.
- **Fios de Intenção:** `threads/` — etapas, dependências, aprovação, cancelamento, retomada e recuperação de execuções interrompidas.
- **Ferramentas:** `tools/` — 17 ferramentas registradas com schema, validação, permissões, risco e log.
- **Provedores:** `providers/` — motor local + Gemini, Groq e OpenRouter opcionais, com timeout e fallback.
- **Persistência:** `database/` — contrato único com adaptadores `node:sqlite` (local/testes) e Cloudflare D1 (publicação), migrações versionadas em código (16 tabelas + `_migrations`).
- **Autenticação:** própria, cookie de sessão HttpOnly/SameSite=Lax/Secure em HTTPS, PBKDF2-SHA256 com 100.000 iterações, código de recuperação de uso único, rate limit no banco, proteção de mesma origem.
- **Publicação:** Freebuff Sites (Cloudflare Workers via OpenNext 1.20.12 + Wrangler 4.148.0 + D1).

## Funcionalidades

| Área | Estado | Observação |
|---|---|---|
| Landing, login, cadastro, recuperação | Concluído | Recuperação por código de uso único, sem e-mail. |
| Dashboard | Concluído | Estatísticas reais e atividade recente. |
| Chat | Concluído | Histórico, anexos, resultados estruturados, cancelamento, seletor de motor. |
| Motor local | Concluído | Matemática, CSV/TSV, JSON, código, documento, memória, projetos, fios; sem simular LLM. |
| Nove agentes | Concluído | Execuções reais registradas em `agent_executions`. |
| 17 ferramentas | Concluído | Schema, permissões, aprovação e log. |
| Memória em 3 camadas | Concluído | Busca lexical, dedupe, limites, expiração, persistência em arquivo testada. |
| Fios de Intenção | Concluído | Dependências, aprovação humana, retomada, cancelamento, recuperação. |
| Projetos e arquivos | Concluído | Limites e auditoria. |
| Provedores externos | Concluído (opcional) | AES-256-GCM, teste de conexão, fallback; sem chave configurada o modo local continua completo. |
| Configurações | Concluído | Perfil, aparência aplicada na hora, preferências, senha, código de recuperação, exportação, limpeza de memória, exclusão de conta. |
| PWA | Concluído | Manifest, ícones, service worker sem cache de `/api`, página offline. |
| Administração por CLI | Concluído | `scripts/create-admin.ts`, `db:migrate`, `db:backup`. |
| Conversa aberta sem provedor externo | Limitado por design | Resposta de limitação honesta. |
| Envio de e-mail | Não incluído | Recuperação por código. |
| MFA / login social | Não incluído | Fora do escopo. |

## Verificações reais (2026-12-22)

- `npm run typecheck` (Next 16.4.6): exit 0.
- `npx eslint .`: 0 erros, 17 avisos.
- `npm test`: 6 arquivos, 45 testes, 45 aprovados (~2 s).
- `npm run build`: exit 0.
- Scripts em banco temporário: `db:migrate` (16 tabelas, migração 1), `admin:create` (admin criado), `db:backup` (212 KB).
- Servidor local (`next dev`) com smoke HTTP: 33/33 verificações.
- `wrangler dev` com D1 local e segredo: 33/33 verificações; `/api/health` com `"database":"Cloudflare D1"`, `"schemaVersion":1`.
- Preview público: `/api/health` 200; landing 200; 33/33 verificações.
- Produção pública: `/api/health` 200 (D1, schema 1); landing e login 200; 33/33 verificações.
- `sites inspect` produção: `published: true`, binding `DB` (D1), segredo `ORVYX_ENCRYPTION_KEY`.

## Decisões importantes

- Next.js fixado em **16.4.6** (sem `^`): Next 16.5 com OpenNext 1.20.x falha no Worker com `ReferenceError: e is not defined` em `load-manifest.external.js`.
- PBKDF2 em **100.000 iterações**: a Cloudflare rejeita valores acima disso em produção; `wrangler dev` local não aplica o limite. Coberto por teste.
- Motor local é determinístico e declara limitações; não simula LLM.
- Chaves externas são criptografadas com AES-256-GCM usando `ORVYX_ENCRYPTION_KEY` (configurado como segredo em preview e produção).
- Em produção, D1 é detectado pelo binding `DB`; SQLite é usado somente local/testes.
- Operações sensíveis em fios (`project.create`, `project.archive`, `memory.delete`) exigem aprovação humana explícita.
- Recuperação de senha usa código de recuperação de uso único porque não há serviço de e-mail.

## Configurações e segredos

- `.env.example` documenta as variáveis. Nenhum segredo é comitado.
- `ORVYX_ENCRYPTION_KEY` está configurado nos segredos de preview e produção do Freebuff Sites. O arquivo local usado na configuração foi removido.
- `ORVYX_BOOTSTRAP_ADMIN_EMAIL` não está definido em produção. Para criar um admin lá, use o cadastro com a variável definida ou promova via banco; localmente use `npm run admin:create`.

## Repositório e publicação

- Repositório: https://github.com/Isaacson991-hub/orvyx — branch `main`, 161 arquivos com conteúdo idêntico ao commit local; CI (`.github/workflows/ci.yml`) aprovada no GitHub Actions.
- Produção: https://orvyx-b20gfr.freebuff.site — publicada.
- Preview: https://orvyx-b20gfr-preview.freebuff.site — deployado (não é o ambiente publicado principal).
- Contas de teste do teste de fumaça existem nos bancos de preview e produção (e-mails únicos `smoke-a-*`/`smoke-b-*`), isoladas entre si e sem privilégios administrativos.

## Problemas conhecidos / observações

- `freebuff-sites-build/` e `freebuff.wrangler.jsonc` são gerados pelo Freebuff Sites e ignorados pelo Git. `freebuff.open-next.config.ts` e `AGENTS.md` também são gerados e agora ignorados.
- O build do Worker pode ser encerrado por memória (código 137) se houver servidores locais ativos; encerre-os antes de `prepare_next`.
- `node_modules` não sobrevive a checkpoints; reinstale com `npm ci`.
- O `wrangler dev` local não reproduz o limite de PBKDF2 nem o bug do Next 16.5; valide sempre no preview/produção.
