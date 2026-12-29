# ORVYX — Autonomous Intelligence Platform

Plataforma full-stack de inteligência autônoma, **local-first**, com motor determinístico próprio, Smart Router universal (motor local + provedores externos), nove agentes funcionais, memória persistente em três camadas, Fios de Intenção com aprovação humana, ferramentas registradas, projetos e interface mobile-first.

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
- **Smart Router universal:** todos os provedores conectados podem responder a qualquer categoria (programação, matemática, ciências, filosofia, escrita, documentos, pesquisa, planejamento, conversa, tecnologia e negócios). A afinidade declarada é indicador, nunca bloqueio. Estratégias: Adaptive Routing (padrão), Local First, Single Provider e somente motor local; seleção manual disponível no chat. Pontuação adaptativa com indicadores observados (começam neutros), janela de contexto, custo estimado, latência e disponibilidade; avaliação da resposta e fallback limitado a 3 tentativas, com o motor local sempre como última rede.
- **Transparência do roteamento:** cada resposta mostra provedor/motor usado, estratégia, categoria, complexidade, motivo da seleção, tempo, tentativas e custo estimado. A página Provedores exibe métricas observadas e as últimas decisões.
- **Chat:** histórico persistente, anexos de arquivo, respostas estruturadas, cancelamento e escolha de motor (Automático, Local First, Somente local ou provedor manual). No modo automático, tarefas determinísticas são priorizadas pelo motor local; provedores externos recebem texto livre e qualquer categoria escolhida manualmente.
- **Provedores externos opcionais:** Google Gemini, Groq e OpenRouter com suporte a texto em qualquer categoria. Chaves são criptografadas com AES-256-GCM no servidor e nunca voltam ao navegador. Em falha ou resultado inadequado, outro provedor elegível assume e o motor local é a última rede de segurança, com aviso explícito. Um provedor com erro de configuração (chave, permissão ou modelo inválido) fica com status de erro e sai da seleção automática até novo teste bem-sucedido ou troca de chave/modelo.
- **Contexto e privacidade:** o ContextManager é independente do provedor, limita tokens, resume turnos antigos, recupera memórias relevantes quando autorizado e redige segredos evidentes antes de enviar dados a serviços externos.
- **Autenticação própria:** PBKDF2-SHA256 (100.000 iterações), cookie de sessão `HttpOnly`/`SameSite=Lax`/`Secure` em HTTPS, token opaco com hash SHA-256 no banco, código de recuperação de uso único, proteção de mesma origem (CSRF), rate limit persistido e auditoria sem dados sensíveis.
- **PWA e aparência:** temas Obsidian e Ivory, acentos Violeta, Gelo e Aurora, modo de movimento reduzido, manifest, service worker e página offline.

## Stack

Next.js 16.4.6 (App Router) · React 19.3.1 · TypeScript 6.0.3 · Tailwind CSS 4.3.5 · Vitest 5.1.2 · `lucide-react` · fontes self-hosted (Manrope e JetBrains Mono) · `sharp` (ícones) · `tsx` (scripts).

Persistência: Supabase PostgreSQL como infraestrutura principal (adaptador `database/postgres.ts`, migrações PostgreSQL 1–6, `schemaVersion: 6` com RLS), SQLite local via `node:sqlite` apenas para desenvolvimento/testes e Cloudflare D1 acessível somente em modo explícito temporário de transição/exportação (`ORVYX_DB=d1`; sem fallback automático). Publicação: Freebuff Sites com OpenNext (`@opennextjs/cloudflare` 1.20.12) e Wrangler 4.148.0.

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

## Persistência no Supabase

Produção usa o Supabase PostgreSQL quando `SUPABASE_DB_URL` está definido ou quando `ORVYX_DB=supabase`. Em produção sem Supabase, a aplicação falha fechado (`SUPABASE_DB_URL_MISSING`) e não usa SQLite nem D1 como fallback silencioso. O desenvolvimento local e os testes usam SQLite. O D1 só fica acessível com `ORVYX_DB=d1` explícito durante a transição autorizada e pela rota administrativa temporária de exportação (ver `docs/SUPABASE_SETUP.md`). O schema PostgreSQL tem 17 tabelas de dados + `_migrations`, migrações 1–6 e RLS por `auth.uid()` em todas as tabelas de usuário. A autenticação própria (PBKDF2 + sessões opacas) foi mantida por compatibilidade com os usuários existentes; a `service_role` key e a string de conexão ficam somente no servidor.

```bash
npm run db:supabase:sql                         # gera supabase/migrations/*.sql
ORVYX_DB=supabase npm run db:migrate            # aplica migrações 1–6 no Supabase
npm run db:export:d1 -- --source sqlite --db-path ./data/orvyx.db --out backups/export.json
npm run db:migrate:supabase -- --input backups/export.json            # simulação
npm run db:migrate:supabase -- --input backups/export.json --apply    # importa em banco vazio em transação única
npm run db:backup:supabase                      # backup lógico JSON independente
```

Em 2026-12-29 a conexão real com o projeto Supabase `hakdzosootiraspbjlfo` foi validada (PostgreSQL 17.12, TLS verificado com a raiz pública Supabase Root 2021 CA, schema **6** com migrações 1–6 e RLS ativa). O schema público está aplicado e sem dados de aplicação; a importação real dos dados do D1 e o corte de produção continuam bloqueados pela ausência de credenciais Cloudflare para exportar o D1 remoto e por autorização explícita. Produção permanece no D1 (schema 4). Guia completo em [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md); procedimentos em [docs/BACKUP.md](docs/BACKUP.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/INSTALL.md](docs/INSTALL.md).

## Verificação

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # 90 testes em 11 arquivos (89 aprovados + 1 teste real do Supabase ignorado sem SUPABASE_DB_URL)
npm run build        # build de produção do Next.js
```

Teste de fumaça HTTP ponta a ponta (40 verificações; cria duas contas temporárias e valida auth, CSRF, chat, roteamento, persistência do histórico, estratégias, memória, fio com aprovação, projetos, arquivos, agentes, ferramentas, provedores e isolamento):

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
core/           motor local (`local-engine.ts`), matemática, CSV/JSON, código, documentos, plano, capacidades, chat, exportação
intelligence/   IntelligenceCore, SmartRouter, ProviderRegistry, ProviderCapabilities, TaskClassifier, ProviderScoring, ExecutionManager, ResponseEvaluator, FallbackManager, ContextManager, RoutingAnalytics
agents/         definições e runtime dos nove agentes
tools/          registro e 17 ferramentas
memory/         memória em três camadas
threads/        Fios de Intenção (etapas, dependências, aprovação, retomada, recuperação)
projects/       projetos e arquivos
providers/      Gemini, Groq, OpenRouter (opcionais) e resolução de provedor
database/       contrato único: adaptadores PostgreSQL/Supabase, SQLite e D1 (transição/exportação); migrações e transferência verificável
lib/            auth, senha, criptografia, validação, API, rate limit, auditoria, settings
public/         ícones, manifest, service worker
scripts/        migração, backup, admin, ícones, teste de fumaça HTTP (ver docs/BACKUP.md)
tests/          suíte Vitest
docs/           documentação técnica
```

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Instalação e operação local](docs/INSTALL.md)
- [API REST](docs/API.md)
- [Motor local](docs/LOCAL_ENGINE.md)
- [Inteligência universal e Smart Router](docs/INTELLIGENCE.md)
- [Agentes e permissões](docs/AGENTS.md)
- [Publicação](docs/DEPLOY.md)
- [Segurança](docs/SECURITY.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Continuidade do desenvolvimento](docs/CONTINUITY.md)

## Limites conhecidos

- O motor local não gera texto livre nem faz pesquisa na internet. Conversa aberta exige um provedor externo configurado; sem ele, a ORVYX responde com uma limitação honesta. O Smart Router encaminha a tarefa, mas não simula essa capacidade.
- O custo estimado usa uma tabela de referência aproximada; modelos fora da tabela exibem custo não disponível em vez de um valor inventado.
- A janela de contexto dos provedores externos é estimada por família de modelo; famílias desconhecidas usam um limite conservador e o contexto é cortado antes do envio.
- A análise de código é estática e heurística: não executa código nem substitui testes.
- A busca na memória é lexical (não usa embeddings).
- Não há envio de e-mail. A recuperação de senha usa código de uso único.
- A chave de criptografia dos provedores é um segredo do servidor (`ORVYX_ENCRYPTION_KEY`). Sem ela, o modo local funciona, mas salvar chaves externas retorna `ENCRYPTION_UNAVAILABLE`.
- O runtime de produção da Cloudflare limita PBKDF2 a 100.000 iterações. Esse valor está fixado e coberto por teste.

## Licença

MIT — veja [LICENSE](LICENSE).
