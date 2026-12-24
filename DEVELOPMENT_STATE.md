# ORVYX — DEVELOPMENT_STATE

Atualizado em: 2026-12-24 (UTC)

## Objetivo geral

Construir a ORVYX, uma plataforma de inteligência artificial autônoma, local-first e modular, com identidade, código, banco, repositório e publicação próprios. O produto funciona sem chaves de API e sem internet no modo local.

## Regra de independência

Nenhum arquivo, código, banco, histórico ou configuração da EIDRA ou de projetos anteriores foi acessado, clonado ou reutilizado. Todo o código foi escrito do zero nesta sessão.

## Estado atual

**Concluído e verificado localmente:** backend, interface, PWA, testes, documentação, scripts, build, runtime Workers, preview e produção publicados na versão 1, código enviado ao GitHub e verificado. **Sessão 2026-12-24 (finalização):** Universal Intelligence & Smart Routing Engine auditado, 16 avisos do ESLint zerados, revisão visual em navegador (desktop e móvel) concluída, bug de rolagem do chat vazio corrigido, potência `**` aceita pelo motor local, migração 2 testada sobre banco v1 com preservação de dados, testes ampliados (67 testes, smoke 40/40), correção de pontuação/fallback encontrada no teste real de produção, GitHub sincronizado e preview/produção publicados com schema 2 e validados.

- **Produção:** https://orvyx-b20gfr.freebuff.site.
- **Preview:** https://orvyx-b20gfr-preview.freebuff.site.
- **Repositório:** https://github.com/Isaacson991-hub/orvyx (branch `main`).
- **Site ID:** `9f65b92f-102b-4d86-bcbc-49e07518df73`.

## Arquitetura

- **Interface:** Next.js 16.4.6 (App Router), React 19.3.1, TypeScript 6.0.3, Tailwind CSS 4.3.5, mobile-first, PWA.
- **API:** route handlers REST em `app/api/**`, respostas `{ ok, data | error }`, `no-store`.
- **Inteligência:** `intelligence/` — IntelligenceCore, SmartRouter, ProviderRegistry, ProviderCapabilities, TaskClassifier, ProviderScoring, ExecutionManager, ResponseEvaluator, FallbackManager, ContextManager, RoutingAnalytics. `core/engine.ts` mantém o contrato e delega ao IntelligenceCore.
- **Núcleo local:** `core/local-engine.ts` — motor local determinístico, matemática segura, CSV/JSON, análise estática, documentos, planejamento. O motor local é candidato do roteador, não apenas fallback; não simula LLM.
- **Agentes:** `agents/` — nove agentes funcionais com ferramentas restritas e registro de execuções.
- **Memória:** `memory/` — curto prazo, longo prazo e operacional no banco, isoladas por usuário.
- **Fios de Intenção:** `threads/` — etapas, dependências, aprovação, cancelamento, retomada e recuperação de execuções interrompidas.
- **Ferramentas:** `tools/` — 17 ferramentas registradas com schema, validação, permissões, risco e log.
- **Provedores:** `providers/` — motor local + Gemini, Groq e OpenRouter opcionais, com timeout, criptografia de chaves e fallback via roteador. Todos os provedores são elegíveis para qualquer categoria.
- **Persistência:** `database/` — contrato único com adaptadores `node:sqlite` (local/testes) e Cloudflare D1 (publicação). Migração 1: 15 tabelas de dados + `_migrations`. Migração 2: `user_settings.routing_strategy`, `provider_metrics`, `routing_decisions` (17 tabelas de dados + `_migrations`).
- **Autenticação:** própria, cookie de sessão HttpOnly/SameSite=Lax/Secure em HTTPS, PBKDF2-SHA256 com 100.000 iterações, código de recuperação de uso único, rate limit no banco, proteção de mesma origem.
- **Publicação:** Freebuff Sites (Cloudflare Workers via OpenNext 1.20.12 + Wrangler 4.148.0 + D1).

## Funcionalidades

| Área | Estado | Observação |
|---|---|---|
| Landing, login, cadastro, recuperação | Concluído | Recuperação por código de uso único, sem e-mail. |
| Dashboard | Concluído | Estatísticas reais e atividade recente. |
| Chat | Concluído | Histórico, anexos, resultados estruturados, cancelamento, seletor com Automático/Local First/Somente local/provedor manual e painel de roteamento. |
| Motor local | Concluído | Matemática, CSV/TSV, JSON, código, documento, memória, projetos, fios; sem simular LLM. |
| Smart Router universal | Concluído (local) | Todos os provedores elegíveis para todas as categorias; Adaptive Routing (padrão), Local First, Single Provider, somente local e seleção manual; pontuação adaptativa com indicadores observados; fallback limitado a 4 tentativas; transparência no chat e na página Provedores; analytics persistido. |
| Contexto compartilhado | Concluído (local) | Histórico, resumo de turnos antigos, memória relevante, orçamento de tokens e redação de segredos antes de envio externo. |
| Nove agentes | Concluído | Execuções reais registradas em `agent_executions`. |
| 17 ferramentas | Concluído | Schema, permissões, aprovação e log. |
| Memória em 3 camadas | Concluído | Busca lexical, dedupe, limites, expiração, persistência em arquivo testada. |
| Fios de Intenção | Concluído | Dependências, aprovação humana, retomada, cancelamento, recuperação. |
| Projetos e arquivos | Concluído | Limites e auditoria. |
| Provedores externos | Concluído (opcional) | AES-256-GCM, teste de conexão, suporte a texto em qualquer categoria; sem chave configurada o modo local continua completo. |
| Configurações | Concluído | Perfil, aparência, provedor padrão, estratégia de roteamento, senha, código de recuperação, exportação, limpeza de memória, exclusão de conta. |
| PWA | Concluído | Manifest, ícones, service worker sem cache de `/api`, página offline. |
| Deploy do Smart Router | Concluído | Código e migração 2 publicados em preview e produção, GitHub atualizado com histórico preservado, smoke 40/40 e E2E real em produção. |
| Conversa aberta sem provedor externo | Limitado por design | Resposta de limitação honesta. |
| Envio de e-mail | Não incluído | Recuperação por código. |
| MFA / login social | Não incluído | Fora do escopo. |

## Verificações reais (2026-12-24)

- `npm run typecheck`: exit 0.
- `npx eslint .`: **0 erros, 0 avisos** (16 avisos corrigidos sem alterar comportamento).
- `npm test`: 8 arquivos, **67 testes**, 67 aprovados (~5 s). Inclui `tests/intelligence.test.ts` (21 testes, com pontuação local x externo e rede de segurança de fallback), `tests/migration.test.ts` (upgrade v1→v2 com preservação de dados e cascata) e `tests/core.test.ts` (potência `**`).
- `npm run build`: exit 0 (rota `/api/routing` incluída).
- Teste de fumaça HTTP local (`next start` + SQLite, schema 2): **40/40** verificações aprovadas, incluindo `routing` no chat, `GET /api/routing`, persistência do histórico com metadados, estratégia salva/recarregada e Local First.
- Migração 2 aplicada de forma lazy no SQLite local/testes; backup local validado com `npm run db:backup` (VACUUM INTO); teste automatizado de upgrade v1→v2 preservou usuário, configurações, conversa, mensagem, provedor e memória existentes.
- Revisão visual real em navegador (proxy de preview, viewport móvel ~390–630 px e desktop 1440 px): registro, chat (vazio, resposta local, painel de roteamento, limitação, persistência), provedores (mobile e desktop) e configurações; sem overflow horizontal; identidade premium preservada.
- Teste real com Groq via API local: chave inválida retornou HTTP 401; erro exibido sem vazar a chave, fallback automático para o motor local e métricas/decisions registraram a falha.
- Preview: `/api/health` com `schemaVersion: 2`; conta/conversa/bio criadas no schema 1 preservadas; `routingStrategy` salvo/recarregado; `2 ** 10 = 1024`; smoke **40/40**.
- Produção: `/api/health` com `schemaVersion: 2`; smoke **40/40**; E2E real com conta nova, motor local, Groq com chave inválida (401), fallback local honesto com status `completed_with_limitations`, estratégia persistida, histórico persistido com roteamento e métricas de falha registradas; nenhum segredo vazou nas respostas.

Verificações da entrega anterior (2026-12-22, versão sem Smart Router): 45/45 testes, 33/33 smoke HTTP em local, `wrangler dev` com D1, preview e produção; CI GitHub aprovada.

## Decisões importantes

- Next.js fixado em **16.4.6** (sem `^`): Next 16.5 com OpenNext 1.20.x falha no Worker com `ReferenceError: e is not defined` em `load-manifest.external.js`.
- PBKDF2 em **100.000 iterações**: a Cloudflare rejeita valores acima disso em produção; `wrangler dev` local não aplica o limite. Coberto por teste.
- Motor local é determinístico e declara limitações; não simula LLM.
- Chaves externas são criptografadas com AES-256-GCM usando `ORVYX_ENCRYPTION_KEY`.
- Em produção, D1 é detectado pelo binding `DB`; SQLite é usado somente local/testes.
- Operações sensíveis em fios (`project.create`, `project.archive`, `memory.delete`) exigem aprovação humana explícita.
- Recuperação de senha usa código de recuperação de uso único porque não há serviço de e-mail.
- Smart Router: afinidade declarada nunca bloqueia categoria; só capacidade técnica real, disponibilidade, janela de contexto e histórico observado afetam a ordem.
- Indicadores observados começam neutros (0,5); custo estimado usa tabela de referência aproximada e retorna "não disponível" para modelo desconhecido.
- Estratégia padrão: Adaptive Routing. Single Provider é acionado por seleção manual ou provedor padrão externo preferencial; Local First tenta o motor local primeiro.
- Fallback é limitado a 4 tentativas (um candidato por provedor), sem execução paralela.
- Contexto externo inclui histórico recente, resumo, memórias relevantes quando `memoryEnabled` está ativo e redige segredos evidentes; o motor local recebe os dados originais.
- Migração 2 é aditiva e não altera dados existentes.

## Configurações e segredos

- `.env.example` documenta as variáveis. Nenhum segredo é comitado.
- `ORVYX_ENCRYPTION_KEY` está configurado nos segredos de preview e produção do Freebuff Sites. O arquivo local usado na configuração foi removido.
- `ORVYX_BOOTSTRAP_ADMIN_EMAIL` não está definido em produção.

## Repositório e publicação

- Repositório: https://github.com/Isaacson991-hub/orvyx — branch `main`; histórico remoto preservado (feature em `079724a`, seguido de commit de correção de pontuação/fallback e documentação). Árvore remota conferida contra o workspace (52/52 blobs idênticos no envio inicial).
- Produção: https://orvyx-b20gfr.freebuff.site — `published: true`, Smart Router e migração 2 ativos (schema 2), smoke 40/40 e E2E aprovados em 2026-12-24.
- Preview: https://orvyx-b20gfr-preview.freebuff.site — `published: true`, schema 2, smoke 40/40, dados pré-migração preservados.
- Contas de teste do teste de fumaça existem nos bancos de preview e produção (e-mails únicos `smoke-a-*`/`smoke-b-*`), isoladas entre si e sem privilégios administrativos.

## Problemas conhecidos / observações

- `freebuff-sites-build/` e `freebuff.wrangler.jsonc` são gerados pelo Freebuff Sites e ignorados pelo Git. `freebuff.open-next.config.ts` e `AGENTS.md` também são gerados e ignorados.
- O build do Worker pode ser encerrado por memória (código 137) se houver servidores locais ativos; encerre-os antes de `prepare_next`.
- `node_modules` não sobrevive a checkpoints; reinstale com `npm ci`.
- O `wrangler dev` local não reproduz o limite de PBKDF2 nem o bug do Next 16.5; valide sempre no preview/produção.
- A UI nova do Smart Router foi revisada visualmente em navegador (móvel e desktop) nesta sessão; ver `docs/CONTINUITY.md`.
- Credencial externa válida não estava disponível: a chave Groq local retornou HTTP 401. O caminho de sucesso de provedor externo real segue coberto por testes com mock; o fallback real 401 foi validado em local, preview e produção.
- Backup/exportação do D1 remoto não foi executado pela ausência de credenciais Cloudflare/wrangler no workspace; a migração 2 é aditiva (ALTER TABLE + CREATE TABLE IF NOT EXISTS), testada em cópia v1 e validada no preview com dados pré-existentes preservados.
- A avaliação de qualidade usa sinais determinísticos (formato, repetição, evidência numérica, recusa/erro), não um juiz semântico externo.
- Custo estimado e janela de contexto são estimativas de referência; modelos desconhecidos usam valores conservadores ou "não disponível".
