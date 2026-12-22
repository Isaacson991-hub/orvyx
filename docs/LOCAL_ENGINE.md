# Motor local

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
| `conversation` / `limitation` | demais mensagens | provedor externo, se resolvido e ativo; senão resposta de limitação |

Ordem de prioridade: plano/Fio de Intenção → JSON → CSV → código → documento → matemática → memória (salvar, consultar) → projetos (listar, criar) → provedores → saudação → ajuda → conversa geral.

## Matemática (`core/math.ts`)

- Parser recursivo próprio; **não usa `eval` nem `Function`**.
- Operadores: `+ - * / % ^`, parênteses, sinais unários, vírgula decimal com ponto.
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

## Fallback externo

Quando um provedor externo é resolvido para conversa aberta e falha (rede, HTTP, timeout de 25 s, cancelamento ou resposta vazia), o motor local responde com uma limitação honesta e anexa `[Fallback local] ...`. O campo `fallbackFrom` indica o provedor que falhou e `notice` explica o ocorrido. Tarefas determinísticas nunca passam pelo provedor externo.
