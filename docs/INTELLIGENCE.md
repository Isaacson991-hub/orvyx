# Inteligência universal e Smart Router

> Auditoria de 2026-12-28: SmartRouter, ProviderRegistry, TaskClassifier, ProviderScoring, FallbackManager, ExecutionManager, IntelligenceCore, ResponseEvaluator, ProviderCapabilities e Local Engine foram revalidados sem alterar o comportamento funcional. `MAX_ATTEMPTS = 3` permanece em `intelligence/smart-router.ts`; provedores padrão preservados (local `orvyx-local-v1`, Gemini `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-120b`, OpenRouter `openai/gpt-4o-mini`). A suíte tem 11 arquivos / 90 testes (89 aprovados + 1 teste real do Supabase ignorado sem `SUPABASE_DB_URL`), incluindo 21 testes de inteligência e 16 de provedores. Nenhum provedor externo foi declarado operacional novo nesta sessão; testes reais anteriores continuam registrados abaixo.

A ORVYX escolhe dinamicamente entre o motor local e qualquer provedor externo conectado. Nenhum provedor é especialista exclusivo: todos são elegíveis para todas as categorias. A afinidade por categoria é apenas um indicador de adequação, nunca um bloqueio. Só capacidades técnicas reais (texto livre, ferramentas determinísticas, janela de contexto, disponibilidade) limitam o que cada motor consegue fazer.

## Módulos (`intelligence/`)

| Módulo | Arquivo | Responsabilidade |
|---|---|---|
| IntelligenceCore | `intelligence-core.ts` | Orquestra classificação, contexto, roteamento, execução, avaliação, fallback e analytics; devolve o `EngineResult` compatível com o contrato antigo, acrescido de `routing`. |
| TaskClassifier | `task-classifier.ts` | Classifica categoria, complexidade, intenção, formato pedido e capacidades necessárias. Usa `detectLocalIntent` do motor local para saber o que ele realmente reconhece. |
| ProviderRegistry | `provider-registry.ts` | Reúne os provedores do usuário (local sempre disponível; externos ativos com chave) e suas capacidades. |
| ProviderCapabilities | `provider-capabilities.ts` | Declara capacidades reais, afinidade por categoria, janela de contexto estimada, custo de referência e limites. Também formata custo e estima tokens. |
| ProviderScoring | `provider-scoring.ts` | Calcula a pontuação adaptativa de cada provedor com pesos que mudam por categoria, complexidade e formato. |
| SmartRouter | `smart-router.ts` | Ordena os provedores elegíveis, define a estratégia (Adaptive, Local First, Single Provider/somente local) e gera o motivo da seleção. |
| ExecutionManager | `execution-manager.ts` | Executa no motor local (`core/local-engine.ts`) ou em provedor externo, medindo latência, tokens e custo estimado. |
| ContextManager | `context-manager.ts` | Monta o contexto compartilhado: histórico recente, resumo de turnos antigos, memória relevante, orçamento de tokens e redação de segredos antes de envio externo. |
| ResponseEvaluator | `response-evaluator.ts` | Verifica conclusão, erro, formato, suficiência, coerência e validação; atribui qualidade de 0 a 1. |
| FallbackManager | `fallback-manager.ts` | Executa tentativas em ordem, avalia cada resultado e troca de motor em falha ou resultado inadequado, com limite máximo de 3 tentativas. |
| RoutingAnalytics | `routing-analytics.ts` | Persiste métricas observadas por provedor e categoria e decisões de roteamento; alimenta a pontuação e a interface. |

`LocalEngine` é o módulo `core/local-engine.ts`, extraído do antigo `core/engine.ts` sem mudar o comportamento determinístico. `core/engine.ts` mantém a assinatura pública `processWithEngine` e delega ao IntelligenceCore.

## Fluxo de uma solicitação

1. `IntelligenceCore` valida a mensagem, carrega configurações do usuário e classifica a tarefa.
2. `ProviderRegistry` lista os motores; `RoutingAnalytics` fornece métricas observadas.
3. `SmartRouter` pontua todos os provedores e ordena os disponíveis. Provedores indisponíveis e em espera curta continuam listados na transparência, mas perdem prioridade.
4. `FallbackManager` executa o primeiro candidato:
   - motor local: `core/local-engine.ts` (ferramentas, agentes, memória, fios, projetos);
   - externo: `ContextManager` monta o contexto e `providers/external.ts` chama a API oficial.
5. `ResponseEvaluator` avalia. Se aprovado, termina. Se falhou ou foi inadequado e há próximo candidato, registra a tentativa e tenta o próximo. Sem ciclos infinitos: no máximo um candidato por provedor, até 3 tentativas (no máximo 2 provedores externos e o motor local como última rede).
6. `RoutingAnalytics` registra cada tentativa e a decisão final. O resultado final inclui `routing` com provedor, motor, motivo, tempo, tentativas, custo estimado, categoria, complexidade, avaliação, candidatos e uso de contexto.
7. `core/chat.ts` persiste a mensagem final uma única vez, com `routing` nos metadados. Tentativas intermediárias não viram mensagens.

## Estratégias e controles

| Controle | Como funciona |
|---|---|
| Automático (padrão) | Usa `routingStrategy` das configurações: `adaptive` (Adaptive Routing), `local_first` (Local First) ou `single` (melhor pontuação primeiro). Funciona sem escolher modelo. |
| Local First | Tenta o motor local primeiro; se ele declarar limitação ou não concluir, encaminha ao melhor provedor externo elegível. |
| Somente motor local | Usa apenas o motor local; nenhum dado sai para serviços externos. |
| Seleção manual no chat | Envia a solicitação ao provedor escolhido, para qualquer categoria, respeitando suas capacidades técnicas reais. Se ele não estiver ativo/configurado, avisa e usa outro elegível. Em falha ou resultado inadequado, outro elegível assume. |
| Provedor padrão externo | Funciona como Single Provider preferencial quando ativo; ao desativar, volta para `auto`. |

As três estratégias pedidas estão implementadas: **Single Provider** (manual ou provedor padrão preferencial), **Local First** e **Adaptive Routing** (padrão). A execução paralela não é usada: não há benefício mensurável demonstrado que justifique o custo extra.

## Pontuação adaptativa

Cada candidato recebe uma pontuação de 0 a 1 com pesos que mudam por categoria, complexidade e formato:

| Critério | O que mede |
|---|---|
| Capacidade/compatibilidade | Afinidade declarada por categoria ajustada por capacidades técnicas reais (texto livre, ferramentas, janela de contexto, formato). |
| Desempenho em tarefas semelhantes | Taxa de sucesso e qualidade observadas na mesma categoria; usa o agregado se a categoria ainda não tiver histórico. |
| Qualidade observada | Média da nota do `ResponseEvaluator` nas execuções reais. |
| Confiabilidade | Taxa de sucesso agregada; falhas consecutivas e espera curta reduzem disponibilidade. |
| Latência | Tempo médio observado; latências menores pontuam mais. |
| Custo estimado | Zero no motor local; nos externos, tabela de referência aproximada ou custo observado. Modelo sem tabela recebe indicador neutro (0,5) e exibe "não disponível". |
| Contexto | Relação entre a janela estimada e os tokens necessários (mensagem + saída esperada + margem). |
| Disponibilidade | Ativo/configurado; falhas consecutivas geram espera curta de 60 s após 2 falhas. Erro de configuração (`auth`, `permission`, `not_found`, `invalid_request`) bloqueia a seleção automática até novo teste ou troca de chave/modelo. |

Indicadores dinâmicos começam **neutros (0,5)** quando não há execuções observadas. Nenhum número de avaliação é inventado. Pesos de exemplo: cálculo valoriza capacidade e confiabilidade; escrita criativa valoriza qualidade e compatibilidade; tarefas complexas aumentam capacidade, qualidade e contexto.

### Custo e contexto

- Custo usa tabela de referência pública aproximada por 1.000 tokens para modelos comuns (`gemini-2.5-flash`, `llama-3.3-70b`, `openai/gpt-4o-mini` etc.). Modelos fora da tabela, como o modelo padrão do Groq `openai/gpt-oss-120b`, retornam `null` e aparecem como "não disponível"; a ORVYX não inventa preço.
- Modelos padrão atuais: motor local `orvyx-local-v1`, Gemini `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-120b` e OpenRouter `openai/gpt-4o-mini`. O modelo continua editável por provedor na tela Provedores; o prefixo `models/` do Gemini é aceito e normalizado no teste de conexão e no chat.
- A janela de contexto é estimada pela família do modelo. Famílias desconhecidas usam limites conservadores (16k–32k). O `ContextManager` corta o histórico para caber no orçamento antes de chamar o provedor.

## Avaliação e recuperação

`ResponseEvaluator` verifica:

- execução concluída e sem erro;
- resposta não vazia e suficientemente longa;
- formato pedido (JSON válido, tópicos/lista, tabela, código, resposta curta);
- sinais de inconsistência: recusa/erro explícito, repetição excessiva de linhas, cálculo externo sem número, resultado matemático local divergente do estruturado;
- validação adicional: tarefa matemática ou de dados respondida por externo precisa de evidência numérica/estrutural; limitação declarada pelo motor local conta como resultado inadequado quando há alternativa.

Em falha de rede/HTTP/timeout, o provedor é marcado como falho e o próximo candidato assume. Em resultado inadequado, o próximo candidato também assume. O plano de roteamento limita a cadeia a 3 tentativas (no máximo 2 provedores externos e o motor local como última rede). A avaliação final aparece em `routing.evaluation`.

## Saúde dos provedores

- O teste de conexão usa orçamento mínimo de 256 tokens, porque modelos como `openai/gpt-oss-120b` consomem tokens em raciocínio interno antes do texto de resposta.
- O tipo da falha fica salvo em `providers.last_error_kind`. Erros de configuração (`auth`, `permission`, `not_found`, `invalid_request`) mostram o status `error` na página Provedores e retiram o provedor da seleção automática até novo teste bem-sucedido ou troca de chave/modelo.
- Falhas temporárias (`rate_limit`, `timeout`, `empty_response`, `server`, `network`) não bloqueiam o provedor; entram nas métricas e na espera curta do roteador.
- O motor local aparece sempre como disponível, independente do provedor padrão.

## Memória e contexto

- O contexto é montado pela ORVYX, independente do provedor.
- Histórico: turnos recentes até o orçamento de tokens; turnos antigos são resumidos de forma extrativa.
- Memória: quando `memoryEnabled` está ativo, até 4 memórias de longo prazo relevantes por busca lexical; quando desativado, nenhuma memória é incluída.
- Privacidade: segredos evidentes (chaves `AIza...`, `gsk_...`, `sk-or-...`, `Bearer ...`, pares `senha:`/`password=` etc.) são substituídos por `[REDIGIDO]` antes de qualquer chamada externa ao provedor; o número de redações aparece em `routing.context.redactions`.
- O motor local recebe a mensagem original e o histórico direto; nada é enviado para fora da aplicação.

## Persistência (migrações 1 a 4)

Migração `2_universal_intelligence_routing` (aditiva, sem alterar dados existentes):

- `user_settings.routing_strategy` (`adaptive` por padrão).
- `provider_metrics`: por usuário, provedor e categoria (`*` é o agregado), com tentativas, sucessos, falhas, soma de qualidade, latência, tokens, custo, falhas consecutivas e último erro.
- `routing_decisions`: estratégia, categoria, complexidade, intenção, solicitado, provedor selecionado, candidatos, tentativas, estado, duração, custo estimado e avaliação.

Migração `3_gemini_default_model_update`: atualiza provedores Gemini salvos com `gemini-2.5-flash` para `gemini-3.5-flash-lite`.

Migração `4_provider_health_and_groq_model_update`: adiciona a coluna `providers.last_error_kind` e atualiza provedores Groq salvos com `llama-3.3-70b-versatile` para `openai/gpt-oss-120b`, limpando o último teste. Modelos personalizados de outros provedores são preservados.

Os dados são isolados por `user_id`; a exclusão da conta remove ambos por cascata. A exportação da conta inclui as duas tabelas.

## Interface

- **Chat:** seletor com Automático (adaptativo), Local First, Somente motor local e provedores configurados. Cada resposta tem um painel "Roteamento" com provedor, motor, estratégia, categoria, complexidade, tentativas, custo estimado, motivo da seleção, tentativas detalhadas, pontuação dos candidatos, avaliação e uso de contexto.
- **Provedores:** seção "Desempenho observado e roteamento" com métricas por provedor (neutras sem histórico) e últimas decisões.
- **Configurações:** provedor padrão e estratégia de roteamento persistidos na conta.
- **API:** `GET /api/routing` devolve métricas e decisões recentes.

## Registro de alterações em componentes existentes (protocolo 13.7)

| Arquivo | Motivo | Comportamento anterior | Comportamento posterior | Testes |
|---|---|---|---|---|
| `core/engine.ts` | Ponto de entrada precisava delegar ao IntelligenceCore | Conteúdo do motor local + chamada externa para conversa | Reexporta tipos e chama `runIntelligence`; contrato `EngineRequest -> EngineResult` preservado | `core.test.ts`, `providers.test.ts`, `intelligence.test.ts` |
| `core/local-engine.ts` | Extração para permitir execução local pelo ExecutionManager | Lógica local dentro de `engine.ts` | Mesmo comportamento determinístico; `processLocalRequest` + `detectLocalIntent`; sem chamada externa | `core.test.ts`, `intelligence.test.ts`, `threads.test.ts` |
| `lib/settings.ts` | Nova estratégia de roteamento | `defaultProvider` apenas | Campo adicional `routingStrategy` (padrão `adaptive`); leitura tolerante a banco antigo | `intelligence.test.ts`, `providers.test.ts` |
| `database/migrations.ts`, `database/schema.sql` | Persistir métricas e decisões | Migração 1 (15 tabelas + `_migrations`) | Migração 2 aditiva: coluna `routing_strategy`, tabelas `provider_metrics` e `routing_decisions`; migrações 3 e 4 atualizam modelos padrão e adicionam `providers.last_error_kind` | `tests/migration.test.ts` (v1 → v4); todos os testes rodam migrações; smoke em schema 4 |
| `app/api/chat/route.ts`, `core/chat.ts` | Aceitar controle Local First e persistir transparência | `provider` em auto/local/externos; metadados sem roteamento | Também aceita `local_first`; metadados incluem `routing`; validações e persistência intactas | `core.test.ts`, `providers.test.ts`, `intelligence.test.ts` |
| `app/api/settings/route.ts` | Salvar `routingStrategy` | Repassava chaves antigas | Também repassa `routingStrategy` | `intelligence.test.ts` |
| `core/export.ts` | Exportação completa com novos dados | Sem métricas/roteamento | Inclui `providerMetrics` e `routingDecisions` | `intelligence.test.ts` (consultas e isolamento) |
| `components/chat-view.tsx` | Controles e transparência | Seletor auto/local/externos; sem trilha de roteamento | Opção Local First, rótulos atualizados e painel de roteamento; layout e identidade preservados | Typecheck, lint, build (UI não testada visualmente) |
| `components/settings-view.tsx` | Configurar estratégia | Apenas provedor padrão | Campo de estratégia e textos atualizados; mesmo layout | Typecheck, lint, build (UI não testada visualmente) |
| `components/providers-view.tsx` | Métricas observadas e decisões | Apenas status/configuração | Nova seção informativa; configuração de chaves preservada | Typecheck, lint, build (UI não testada visualmente) |
| `components/dashboard-view.tsx` | Texto do modo padrão | "automático (local)" | "automático (adaptativo)" | Build |
| `tests/providers.test.ts` | Regra antiga "determinística nunca chama externo" foi substituída por liberdade universal | `provider: gemini` em cálculo não chamava externo | Seleção manual chama o externo; resposta inadequada cai no motor local; automático continua local | `providers.test.ts` 5/5 |
| `scripts/smoke-http.mjs` | Cobrir roteamento no teste de fumaça | 33 verificações | 40 verificações (inclui `routing` no chat, `/api/routing`, persistência do histórico com metadados, estratégia salva/recarregada e Local First) | Smoke local 40/40 |
| `docs/*`, `README.md`, arquivos de continuidade | Documentar arquitetura, mudanças e estado | Documentação anterior | Arquitetura, API, motor local, inteligência e continuidade atualizadas | Revisão de texto |
| `providers/service.ts` | O modelo padrão do Groq não estava mais disponível na API (HTTP 404 `model_not_found`) | `defaultModel: llama-3.3-70b-versatile` | `defaultModel: openai/gpt-oss-120b`, validado com requisição real (HTTP 200) | `providers.test.ts`, `intelligence.test.ts`, E2E real local |
| `core/chat.ts` | Falha inesperada do motor deixava a mensagem do usuário órfã no histórico | Comentário previa remoção, mas não removia | Remove a mensagem recém-inserida por `id` e usuário antes de propagar o erro | `tests/chat-orphan.test.ts` |
| `components/dashboard-view.tsx` | Dashboard tinha overflow horizontal em 360–430 px (449 px de largura mínima em cards) | Colunas do grid sem `min-w-0` | Colunas receberam `min-w-0`; layout e identidade preservados | Revisão visual em navegador (360/390/430/768/1440, sem overflow) |
| `providers/external.ts` | `openai/gpt-oss-120b` gasta tokens em raciocínio e o teste com 16 tokens retornava `empty_response`; Gemini com prefixo `models/` falhava no chat | Orçamento de teste insuficiente e prefixo não normalizado no chat | Orçamento mínimo de 256 tokens nos três provedores, prefixo `models/` normalizado também no chat e timeout exibido em ms quando menor que 1 s | `tests/providers.test.ts` |
| `providers/service.ts`, `components/status.ts` | Provedor com chave/modelo inválido continuava elegível e podia ser selecionado automaticamente | Sem status próprio de erro de configuração; motor local dependia do provedor padrão | Status `error` ("Erro de configuração") bloqueia a seleção automática até novo teste ou troca; motor local sempre disponível; `isDefault` validado antes da gravação | `tests/providers.test.ts` |
| `core/local-engine.ts` | Análise de código do agente CRÍTICO devolvia o envelope `{ analysis, review }` sem desembrulhar | Resposta sem achados, veredito e linguagem reais | O ramo de código desembrulha `analysis` e devolve dados estruturados completos | `tests/core.test.ts` |

Nenhum componente de autenticação, memória, agentes, ferramentas, Fios de Intenção, projetos, banco existente ou identidade visual foi removido ou substituído. `providers/service.ts` e `providers/external.ts` não precisaram ser alterados.

## Limites declarados

- O motor local continua sem geração de texto livre; quando não há provedor externo, ele responde com limitação honesta.
- O custo é uma estimativa de referência e pode variar conforme preço e uso reais do provedor.
- A janela de contexto é estimada por família de modelo; modelos desconhecidos usam valor conservador.
- A qualidade observada vem do avaliador determinístico da ORVYX, não de uma avaliação humana por amostra.
- A avaliação de coerência usa sinais determinísticos (formato, repetição, evidência numérica, recusa/erro), não um juiz semântico externo.
- Provedores externos atuais não recebem ferramentas nativas; quando a tarefa exige ferramentas locais, o roteamento adaptativo prioriza o motor local.
