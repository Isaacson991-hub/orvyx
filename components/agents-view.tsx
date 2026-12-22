"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Bot, Play, RefreshCw, ShieldCheck, Sparkles, Wrench } from "lucide-react";
import { Badge, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { AGENT_ROLE_SHORT, type UiTone } from "@/components/status";
import { api, errorMessage, formatRelative } from "@/lib/client";

interface AgentRecent {
  id: string;
  threadId: string | null;
  task: string;
  status: string;
  summary: string;
  error: string | null;
  durationMs: number;
  createdAt: string;
}

interface AgentInfo {
  id: string;
  name: string;
  role: string;
  description: string;
  accent: string;
  responsibilities: string[];
  tools: string[];
  limitations: string[];
  stats: { total: number; completed: number; failed: number };
  recent: AgentRecent[];
}

interface RunResult {
  executionId: string;
  agentId: string;
  agentName: string;
  status: "completed" | "failed";
  summary: string;
  data: unknown;
  toolsUsed: string[];
  limitations: string[];
  durationMs: number;
  error?: string;
}

function statusTone(status: string): UiTone {
  if (status === "completed") return "green";
  if (status === "failed") return "red";
  return "gray";
}

export function AgentsView() {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runAgent, setRunAgent] = useState<AgentInfo | null>(null);
  const [task, setTask] = useState("");
  const [toolId, setToolId] = useState("");
  const [toolInput, setToolInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<RunResult | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api<{ agents: AgentInfo[] }>("/api/agents");
      setAgents(data.agents);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga inicial assíncrona: o estado só muda após a resposta da API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function openRun(agent: AgentInfo) {
    setRunAgent(agent);
    setTask("");
    setToolId("");
    setToolInput("");
    setRunError(null);
    setRunResult(null);
  }

  function closeRun() {
    if (running) return;
    setRunAgent(null);
    setRunResult(null);
    setRunError(null);
  }

  async function submitRun(event: FormEvent) {
    event.preventDefault();
    if (!runAgent || running) return;
    setRunError(null);
    setRunResult(null);
    if (task.trim().length < 2) {
      setRunError("Descreva a tarefa com pelo menos 2 caracteres.");
      return;
    }
    let parsedInput: Record<string, unknown> | undefined;
    if (toolId) {
      const raw = toolInput.trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as unknown;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not-object");
          parsedInput = parsed as Record<string, unknown>;
        } catch {
          setRunError("A entrada da ferramenta precisa ser um objeto JSON válido, por exemplo: {\"expression\": \"(12 + 8) * 3\"}.");
          return;
        }
      }
    }
    setRunning(true);
    try {
      const data = await api<{ run: RunResult }>(`/api/agents/${encodeURIComponent(runAgent.id)}/run`, {
        method: "POST",
        body: { task: task.trim(), ...(toolId ? { toolId, input: parsedInput ?? {} } : {}) },
      });
      setRunResult(data.run);
      void load();
    } catch (err) {
      setRunError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  const totalAvailableTools = new Set(agents.flatMap((agent) => agent.tools)).size;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Sistema multiagente"
        title="Nove agentes, funções reais"
        description="Cada agente tem identidade funcional, responsabilidades delimitadas, ferramentas permitidas e histórico de execução registrado no banco. O NÚCLEO coordena; os especialistas executam."
        actions={
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} /> Atualizar
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(); }} />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          { icon: Bot, label: "Agentes funcionais", value: "9", text: "Implementações distintas, não personas visuais." },
          { icon: Wrench, label: "Ferramentas registradas", value: String(totalAvailableTools || 17), text: "Com esquema, validação, risco e log." },
          { icon: ShieldCheck, label: "Permissões por agente", value: "Mínimas", text: "Cada ferramenta declara quais agentes podem usá-la." },
        ].map((item) => (
          <div key={item.label} className="card flex items-start gap-3 p-4">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
              <item.icon size={17} />
            </span>
            <div>
              <div className="text-[18px] font-extrabold tracking-[-0.03em] text-[var(--text)]">{item.value}</div>
              <div className="text-[12px] font-semibold text-[var(--text-soft)]">{item.label}</div>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">{item.text}</p>
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <LoadingBlock key={i} lines={5} />)}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <article key={agent.id} className="card card-pad flex flex-col">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] text-[13px] font-extrabold tracking-[0.06em]" style={{ color: agent.accent }}>
                  {agent.name.slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-extrabold tracking-[0.04em] text-[var(--text)]">{agent.name}</h2>
                    <Badge tone="green">
                      <span className="live-dot" /> disponível
                    </Badge>
                  </div>
                  <div className="mt-0.5 text-[11.5px] font-semibold text-[var(--accent-strong)]">{AGENT_ROLE_SHORT[agent.id] ?? agent.role}</div>
                </div>
              </div>

              <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-soft)]">{agent.description}</p>

              <div className="mt-4">
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">Responsabilidades</div>
                <ul className="space-y-1">
                  {agent.responsibilities.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--muted)]">
                      <span className="mt-[7px] h-1 w-1 flex-none rounded-full bg-[var(--accent-strong)]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">Ferramentas permitidas</div>
                {agent.tools.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {agent.tools.map((tool) => <span key={tool} className="badge badge-gray font-mono !text-[10.5px]">{tool}</span>)}
                  </div>
                ) : (
                  <p className="text-[12px] text-[var(--muted)]">Sem ferramentas diretas. Coordena e delega aos especialistas.</p>
                )}
              </div>

              <details className="group mt-3">
                <summary className="cursor-pointer list-none text-[11.5px] font-semibold text-[var(--muted)] hover:text-[var(--text)]">Limitações declaradas</summary>
                <ul className="mt-1.5 space-y-1">
                  {agent.limitations.map((item) => (
                    <li key={item} className="text-[11.5px] leading-relaxed text-[var(--faint)]">• {item}</li>
                  ))}
                </ul>
              </details>

              <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">Execuções</span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">{agent.stats.total} total · {agent.stats.completed} ok · {agent.stats.failed} falha(s)</span>
                </div>
                {agent.recent.length ? (
                  <ul className="space-y-2">
                    {agent.recent.slice(0, 2).map((run) => (
                      <li key={run.id} className="border-t border-[var(--border)] pt-2 first:border-t-0 first:pt-0">
                        <div className="flex items-start justify-between gap-2">
                          <span className="line-clamp-1 min-w-0 text-[11.5px] font-semibold text-[var(--text-soft)]">{run.task}</span>
                          <Badge tone={statusTone(run.status)}>{run.status === "completed" ? "ok" : "falhou"}</Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--muted)]">{run.summary || run.error || "Sem resumo."}</p>
                        <div className="mt-1 flex items-center gap-2 text-[10.5px] text-[var(--faint)]">
                          <span>{formatRelative(run.createdAt)}</span>
                          {run.threadId ? <Link href={`/threads/${run.threadId}`} className="font-semibold text-[var(--accent-strong)] hover:underline">ver fio</Link> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11.5px] leading-relaxed text-[var(--faint)]">Nenhuma execução registrada ainda.</p>
                )}
              </div>

              <button type="button" onClick={() => openRun(agent)} className="btn btn-secondary mt-4 w-full">
                <Play size={14} /> Executar agente
              </button>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(runAgent)}
        onClose={closeRun}
        title={`Executar ${runAgent?.name ?? "agente"}`}
        subtitle="A execução é real, fica registrada no histórico e respeita as ferramentas permitidas para este agente."
        wide
      >
        {runAgent ? (
          <form onSubmit={submitRun}>
            {runError ? <div className="form-error" role="alert"><span>{runError}</span></div> : null}
            <div className="field">
              <label className="label" htmlFor="agent-task">
                Tarefa
              </label>
              <textarea id="agent-task" className="textarea" value={task} onChange={(e) => setTask(e.target.value)} placeholder="Ex.: Analisar a viabilidade de um aplicativo de controle financeiro pessoal" maxLength={8000} required autoFocus />
              <p className="hint">O agente trabalha com regras determinísticas e ferramentas autorizadas. Ele declara quando falta informação.</p>
            </div>
            {runAgent.tools.length ? (
              <>
                <div className="field">
                  <label className="label" htmlFor="agent-tool">
                    Ferramenta (opcional)
                  </label>
                  <select id="agent-tool" className="select" value={toolId} onChange={(e) => { setToolId(e.target.value); setToolInput(""); }}>
                    <option value="">Automática / comportamento padrão do agente</option>
                    {runAgent.tools.map((tool) => <option key={tool} value={tool}>{tool}</option>)}
                  </select>
                  <p className="hint">Sem ferramenta, o agente usa a rotina padrão: planejar, gerar blueprint, pesquisar na memória, revisar ou orientar.</p>
                </div>
                {toolId ? (
                  <div className="field">
                    <label className="label" htmlFor="agent-tool-input">
                      Entrada da ferramenta (JSON)
                    </label>
                    <textarea
                      id="agent-tool-input"
                      className="textarea font-mono !text-[12.5px]"
                      value={toolInput}
                      onChange={(e) => setToolInput(e.target.value)}
                      placeholder={
                        toolId === "math.evaluate"
                          ? '{"expression": "(12 + 8) * 3 / 4"}'
                          : toolId === "data.csv"
                            ? '{"csv": "produto,preco\\nA,10\\nB,25"}'
                            : toolId === "code.static_analysis"
                              ? '{"code": "const senha = \\"123456789\\";"}'
                              : toolId === "project.create"
                                ? '{"name": "Meu Projeto", "description": "Descrição"}'
                                : '{}'
                      }
                    />
                    <p className="hint">Objeto JSON conforme o esquema da ferramenta. Deixe vazio para enviar {"{}"} quando não houver campos obrigatórios.</p>
                  </div>
                ) : null}
              </>
            ) : null}

            <button type="submit" className="btn btn-primary w-full" disabled={running}>
              {running ? <Spinner /> : <Sparkles size={15} />}
              {running ? "Executando..." : `Executar ${runAgent.name}`}
            </button>

            {runResult ? (
              <div className="mt-5 animate-in">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge tone={runResult.status === "completed" ? "green" : "red"}>{runResult.status === "completed" ? "Concluído" : "Falhou"}</Badge>
                  <span className="font-mono text-[11px] text-[var(--faint)]">{runResult.durationMs} ms · {runResult.executionId.slice(0, 8)}</span>
                  {runResult.toolsUsed.map((tool) => <span key={tool} className="badge badge-gray font-mono !text-[10.5px]">{tool}</span>)}
                </div>
                <div className={`notice ${runResult.status === "completed" ? "notice-success" : "notice-danger"} block`}>
                  <p className="whitespace-pre-wrap break-words font-medium">{runResult.summary}</p>
                </div>
                {runResult.limitations.length ? (
                  <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-[var(--faint)]">
                    {runResult.limitations.map((item, i) => <li key={i}>Limitação: {item}</li>)}
                  </ul>
                ) : null}
                <details className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]">
                  <summary className="cursor-pointer px-3 py-2 text-[12px] font-semibold text-[var(--muted)]">Ver resultado estruturado (JSON)</summary>
                  <div className="border-t border-[var(--border)] p-3">
                    <pre className="code-block max-h-[300px]">{JSON.stringify(runResult.data, null, 2)}</pre>
                  </div>
                </details>
                {runResult.status === "completed" && runAgent.id === "construtor" ? (
                  <Link href="/projects" className="btn btn-secondary btn-sm mt-3">
                    Abrir Projetos <ArrowUpRight size={14} />
                  </Link>
                ) : null}
              </div>
            ) : null}
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
