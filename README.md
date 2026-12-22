# ORVYX — Autonomous Intelligence Platform

Plataforma full-stack de inteligência autônoma, **local-first**, com motor determinístico próprio, nove agentes funcionais, memória persistente em três camadas, Fios de Intenção com aprovação humana, ferramentas registradas, projetos e interface mobile-first.

- **Produção:** https://orvyx-b20gfr.freebuff.site
- **Preview:** https://orvyx-b20gfr-preview.freebuff.site
- **Repositório:** https://github.com/Isaacson991-hub/orvyx

## O que a ORVYX faz

- **Motor local sem API e sem internet:** matemática segura (sem `eval`), análise de CSV/TSV, descrição de JSON, análise estática heurística de código, organização de documentos, planejamento, memória, projetos e provedores. Quando não sabe algo, o motor local diz que não sabe — ele não simula um LLM.
- **Nove agentes com execução real:** NÚCLEO, ESTRATEGISTA, CONSTRUTOR, CRÍTICO, CRIADOR, PESQUISADOR, ANALISTA, EXECUTOR e CURADOR. Cada um tem ferramentas restritas e cada execução é registrada em `agent_executions`.
- **17 ferramentas registradas:** entrada validada por schema, permissão por agente, risco, registro em `tool_executions` e aprovação obrigatória em fios para `project.create`, `project.archive` e `memory.delete`.
- **Memória em três camadas:** curto prazo (contexto de conversa com expiração), longo prazo (preferências e fatos) e operacional (resultados de fios). Busca lexical com relevância, deduplicação e isolamento por usuário.
- **Fios de Intenção:** objetivo → plano com etapas e dependências → execução → revisão → resultado. Operações sensíveis param em `awaiting_approval`. Há cancelamento, retomada, recuperação de execuções interrompidas e nenhuma etapa conclui sem resultado comprovado.
- **Projetos e arquivos:** projetos com arquivos de até 300 KB, versionamento por atualização, auditoria e limites por conta.
- **Chat:** histórico persistente, anexos de arquivo, respostas estruturadas, cancelamento e escolha de motor. Tarefas determinísticas sempre usam o motor local.
- **Provedores externos opcionais:** Google Gemini, Groq e OpenRouter apenas para conversa aberta. Chaves são criptografadas com AES-256-GCM no servidor e nunca voltam ao navegador. Em falha, há fallback local com aviso explícito.
- **Autenticação própria:** PBKDF2-SHA256 (100.000 iterações), cookie de sessão `HttpOnly`/`SameSite=Lax`/`Secure` em HTTPS, token opaco com hash SHA-256 no banco, código de recuperação de uso único, proteção de mesma origem (CSRF), rate limit persistido e auditoria sem dados sensíveis.
- **PWA e aparência:** temas Obsidian e Ivory, acentos Violeta, Gelo e Aurora, modo de movimento reduzido, manifest, service worker e página offline.

## Stack

Next.js 16.4.6 (App Router) · React 19.3.1 · TypeScript 6.0.3 · Tailwind CSS 4.3.5 · Vitest 5.1.2 · `lucide-react` · fontes self-hosted (Manrope e JetBrains Mono) · `sharp` (ícones) · `tsx` (scripts).

Persistência: SQLite local via `node:sqlite` (sem dependência nativa) e Cloudflare D1 em produção. Publicação: Freebuff Sites com OpenNext (`@opennextjs/cloudflare` 1.20.12) e Wrangler 4.148.0.

## Executar localmente

Requisitos: Node.js 22.5 ou superior (desenvolvido e testado com 24.22.1) e npm.

```bash
npm ci
cp .env.example .env            # opcional: o modo local funciona sem nenhuma variável
npm run db:migrate              # aplica as migrações (também ocorre de forma preguiçosa)
npm run dev                     # http://localhost:3000
```

Crie sua conta em `/register`. Guarde o código de recuperação exibido: sem serviço de e-mail, ele é a única forma de redefinir a senha.

Para gerar um administrador por linha de comando:

```bash
npm run admin:create -- --email admin@exemplo.com --name "Admin" --password "Senha forte 123"
```

## Verificação

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # 45 testes em 6 arquivos (Vitest)
npm run build        # build de produção do Next.js
```

Teste de fumaça HTTP ponta a ponta (cria duas contas temporárias e valida auth, CSRF, chat, memória, fio com aprovação, projetos, arquivos, agentes, ferramentas, provedores e isolamento):

```bash
# com o app rodando em http://127.0.0.1:3000
node scripts/smoke-http.mjs

# ou contra uma URL publicada
BASE_URL=https://orvyx-b20gfr.freebuff.site node scripts/smoke-http.mjs
```

## Estrutura

```
app/            páginas (App Router) e rotas de API
components/     interface (landing, auth, shell, chat, agentes, projetos, fios, memória, provedores, configurações)
core/           motor local: matemática, CSV/JSON, código, documentos, plano, capacidades, chat, exportação
agents/         definições e runtime dos nove agentes
tools/          registro e 17 ferramentas
memory/         memória em três camadas
threads/        Fios de Intenção (etapas, dependências, aprovação, retomada, recuperação)
projects/       projetos e arquivos
providers/      Gemini, Groq, OpenRouter (opcionais) e resolução de provedor
database/       contrato único: adaptadores SQLite e D1, migrações versionadas
lib/            auth, senha, criptografia, validação, API, rate limit, auditoria, settings
public/         ícones, manifest, service worker
scripts/        migração, backup, admin, ícones, teste de fumaça HTTP
tests/          suíte Vitest
docs/           documentação técnica
```

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Instalação e operação local](docs/INSTALL.md)
- [API REST](docs/API.md)
- [Motor local](docs/LOCAL_ENGINE.md)
- [Agentes e permissões](docs/AGENTS.md)
- [Publicação](docs/DEPLOY.md)
- [Segurança](docs/SECURITY.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Continuidade do desenvolvimento](docs/CONTINUITY.md)

## Limites conhecidos

- O motor local não gera texto livre nem faz pesquisa na internet. Conversa aberta exige um provedor externo configurado; sem ele, a ORVYX responde com uma limitação honesta.
- A análise de código é estática e heurística: não executa código nem substitui testes.
- A busca na memória é lexical (não usa embeddings).
- Não há envio de e-mail. A recuperação de senha usa código de uso único.
- A chave de criptografia dos provedores é um segredo do servidor (`ORVYX_ENCRYPTION_KEY`). Sem ela, o modo local funciona, mas salvar chaves externas retorna `ENCRYPTION_UNAVAILABLE`.
- O runtime de produção da Cloudflare limita PBKDF2 a 100.000 iterações. Esse valor está fixado e coberto por teste.

## Licença

MIT — veja [LICENSE](LICENSE).
