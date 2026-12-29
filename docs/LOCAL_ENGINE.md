# Motor local

> Nota de persistência (2026-12-28): o motor local não foi alterado pela migração para Supabase PostgreSQL. A suíte `tests/postgres-app.test.ts` confirma que o cálculo local (`2 ** 10 = 1024`), roteamento, memória, projetos e fios funcionam sobre o adaptador PostgreSQL com o mesmo contrato do SQLite.

O motor local (`orvyx-local-v1`) é determinístico. Ele reconhece intenções por regras, executa ferramentas reais e devolve resultados estruturados. **Não** gera texto livre, não finge raciocínio de LLM e não acessa a internet.

## Intenções reconhecidas

| Intenção | Exemplos de gatilho | Execução |
|---|---|---|
| `thread` | "crie um plano para...", "planeje...", objetivo + CSV/código/documento | `createThread` + `runThread` |
| `json` | bloco ```` ```json ```` ou objeto JSON colado | agente ANALISTA + `data.json` |
| `csv` | bloco `csv`/`tsv`, ou mensagem com "csv/planilha/tabela" seguida de linhas delimitadas | agente ANALISTA + `data.csv` |
| `code` | bloco com linguagem de código ou heurística (`function`, `def`, `=>`, `SELECT ... FROM` etc.) | agente CRÍTICO + `code.static_analysis` |
| `document` | bloco `markdown`/`text` ou "organize este documento" com texto | agente CRIADOR + `document.organize` |
| `math` | "calcule ...", expressões aritméticas | agente ANALISTA + `math.evaluate` |
| `memory_save` | "lembre que ...", "guarde que ...", "anote que ..." | agente CURADOR + `memory.save` (longo prazo) |
| `memory_search` | "o que você lembra sobre ...", "busque na memória ..." | agente CURADOR + `memory.search` |
| `project_list` | "listar meus projetos", "meus projetos" | agente CONSTRUTOR + `project.list` |
| `project_create` | "criar projeto Nome", "novo projeto: ..." | agente CONSTRUTOR + `project.create` |
| `provider_status` | "status dos provedores", "quais provedores..." | agente EXECUTOR + `integration.provider_status` |
| `smalltalk` | "oi", "olá", "bom dia" | saudação fixa |
| `help` | "ajuda", "capacidades", "o que você faz" | lista de capacidades e limites |
| `conversation` / `limitation` | demais mensagens | o motor local devolve resposta de limitação honesta; o Smart Router pode encaminhar a tarefa a um provedor externo antes de chamar o motor local |

Ordem de prioridade: plano/Fio de Intenção → JSON → CSV → código → documento → matemática → memória (salvar, consultar) → projetos (listar, criar) → provedores → saudação → ajuda → conversa geral.

## Matemática (`core/math.ts`)

- Parser recursivo próprio; **não usa `eval` nem `Function`**.
- Operadores: `+ - * / % ^` (e `**` como sinônimo de `^`), parênteses, sinais unários, vírgula decimal com ponto.
- Funções: `sqrt`, `cbrt`, `abs`, `sin`, `cos`, `tan`, `log` (base 10), `log10`, `log2`, `ln`, `exp`, `floor`, `ceil`, `round`, `pow`, `min`, `max`.
- Constantes: `pi`, `e`, `tau`.
- Limite de 300 caracteres; rejeita resultado não finito e caracteres não permitidos. Aritmética IEEE 754; arredondamentos decimais podem ocorrer.

## Dados (`core/csv.ts`)

- **CSV/TSV:** detecta delimitador (`,`, `;`, tab, `|`), respeita aspas, limita linhas analisadas e sinaliza truncamento. Perfil por coluna: tipo (`number`, `date`, `text`, `empty`), ausentes, únicos, estatísticas (soma, média, mediana, mín, máx, desvio) ou valores mais frequentes. Qualidade: células vazias, linhas duplicadas, percentual de preenchimento. Prévia tabular.
- **JSON:** descreve tipo raiz, contagem de nós, profundidade, chaves, tamanho de arrays e campos com presença percentual e tipos encontrados.
- **Transformações:** `sort`, `filter`, `select`, `aggregate` pela ferramenta `data.transform`.

## Código (`core/code-analysis.ts`)

Análise estática e heurística, sem executar o código:

- Detecta linguagem provável (JS/TS, Python, SQL, etc.).
- Conta linhas, funções e classes; calcula pontuação e veredito.
- O agente CRÍTICO envolve o resultado em `{ analysis, review }`; o motor local desembrulha `analysis` e devolve achados, veredito e linguagem reais na resposta estruturada.
- Regras para segredos embutidos, `eval`/execução dinâmica, `innerHTML`, SQL concatenado, `pickle`, `shell=True` e outros sinais; cada achado tem severidade, linha, regra e mensagem.
- Declara limitações: não substitui testes nem revisão humana.

## Documento (`core/document.ts`)

Extrai título, títulos internos, parágrafos, extensão (palavras, caracteres, tempo de leitura), tópicos por seção e frases mais recorrentes/relevantes.

## Planejamento (`core/planner.ts`)

| Tipo | Etapas |
|---|---|
| CSV | Analisar o CSV (ANALISTA, `data.csv`) → Revisar a análise (CRÍTICO) → Registrar na memória operacional (CURADOR, `memory.save`) |
| Código | Análise estática (CRÍTICO, `code.static_analysis`) → Consolidar recomendações (CONSTRUTOR) → Registrar na memória operacional |
| Documento | Organizar documento (CRIADOR, `document.organize`) → Revisar (CRÍTICO) → Registrar na memória operacional |
| Projeto | Definir escopo (ESTRATEGISTA) → Criar projeto (CONSTRUTOR, `project.create`, **sensível**) → Blueprint técnico (CONSTRUTOR, `project.structure`) → Revisar (CRÍTICO, depende de criação e blueprint) → Registrar na memória de longo prazo (CURADOR) |
| Pesquisa | Pesquisar memória e projetos (PESQUISADOR) → Organizar achados (CURADOR) → Registrar |
| Genérico | Objetivo → Decomposição → Execução da etapa possível → Registro |

Cada etapa declara agente, ferramenta (quando houver), entrada e dependências. O plano não é texto decorativo: as etapas são executadas e comprovadas.

## Limites declarados

- Conversa aberta, criatividade textual e conhecimento externo não fazem parte do motor local.
- A análise de CSV é descritiva; relações entre colunas não são tratadas como causalidade.
- A busca na memória usa sobreposição de termos (sem embeddings) e importância.
- Não há shell, sistema de arquivos do servidor ou rede arbitrária em nenhuma ferramenta.

## Roteamento e fallback externo

O motor local é um candidato do Smart Router (`intelligence/`), não apenas um fallback. Cada solicitação é classificada e pontuada junto com os provedores externos ativos. Ele aparece sempre como disponível, independente do provedor padrão configurado.

- **Adaptive Routing (padrão):** tarefas determinísticas que o motor local resolve com ferramentas são priorizadas por ele; texto livre, conhecimento externo e escrita criativa vão para o melhor provedor externo ativo. Sem provedor externo, o motor local responde com limitação honesta.
- **Local First:** o motor local tenta primeiro; se declarar limitação ou não concluir, a solicitação é encaminhada ao melhor provedor externo elegível.
- **Single Provider / manual:** o provedor escolhido recebe a solicitação, inclusive tarefas determinísticas; se falhar ou entregar resultado inadequado, outro elegível assume. Somente o modo local nunca chama serviços externos.

Quando um provedor externo falha (rede, HTTP, timeout de 25 s, cancelamento ou resposta vazia) ou devolve resultado inadequado, o `FallbackManager` registra a tentativa, atualiza as métricas do provedor e tenta o próximo candidato, com no máximo 3 tentativas, e o motor local é sempre a última rede da cadeia. Se nenhum provedor externo resolver, o motor local responde: em tarefa determinística, com o resultado exato; em conversa aberta, com uma limitação honesta e `[Fallback local] ...`. Os campos `fallbackFrom`, `notice` e `routing` explicam o ocorrido.
