"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, CircleAlert, Clock, Lock, Play, RefreshCw, RotateCcw, ShieldCheck, Square, Workflow } from "lucide-react";
import { Badge, EmptyState, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { stepLabel, stepTone, threadLabel, threadTone } from "@/components/status";
import { api, errorMessage, formatDate, formatRelative } from "@/lib/client";

interface StepResult {
  summary: string;
  data?: unknown;
  limitations?: string[];
  agentExecutionId?: string;
  agentId?: string;
  toolsUsed?: string[];
  completedAt?: string;
}

interface ThreadStep {
  id: string;
  position: number;
  title: string;
  description: string;
  agentId: string;
  agentName: string;
  toolId: string | null;
  toolInput: Record<string, unknown>;
  dependsOn: string[];
  status: string;
  result: StepResult | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  approvedAt: string | null;
  requiresApproval: boolean;
  createdAt: string;
}

interface Thread {
  id: string;
  conversationId: string | null;
  projectId: string | null;
  title: string;
  objective: string;
  description: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  totalSteps: number;
  completedSteps: number;
  progress: number;
  steps?: ThreadStep[];
}

export function ThreadDetail({ threadId }: { threadId: string }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<"approve" | "resume" | "cancel" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api<{ thread: Thread }>(`/api/threads/${encodeURIComponent(threadId)}`);
      setThread(data.thread);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    // Carga inicial assíncrona do fio.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function runAction(kind: "approve" | "resume" | "cancel", stepId?: string) {
    if (action) return;
    setAction(kind);
    setActionError(null);
    try {
      const endpoint = kind === "approve" ? "approve" : kind === "resume" ? "resume" : "cancel";
      const data = await api<{ thread: Thread }>(`/api/threads/${encodeURIComponent(threadId)}/${endpoint}`, {
        method: "POST",
        body: kind === "approve" && stepId ? { stepId } : {},
      });
      setThread(data.thread);
      setCancelOpen(false);
    } catch (err) {
      setActionError(errorMessage(err));
      if (kind === "cancel") setCancelOpen(false);
    } finally {
      setAction(null);
    }
  }

  if (loading) {
    return (
      <div className="page space-y-4">
        <div className="skeleton h-5 w-32" />
        <div className="skeleton h-12 w-2/3" />
        <LoadingBlock lines={6} />
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="page">
        <Link href="/threads" className="btn btn-ghost btn-sm -ml-2"><ArrowLeft size={15} /> Fios de Intenção</Link>
        <div className="mt-5"><ErrorBanner message={error ?? "Fio não encontrado."} onRetry={() => { setLoading(true); void load(); }} /></div>
      </div>
    );
  }

  const steps = thread.steps ?? [];
  const byId = new Map(steps.map((step) => [step.id, step]));
  const pendingSensitive = steps.find((step) => step.status === "pending" && step.requiresApproval && !step.approvedAt);
  const canCancel = !["completed", "cancelled"].includes(thread.status);
  const showApprove = thread.status === "awaiting_approval" && Boolean(pendingSensitive);
  const showResume = thread.status === "pending" || thread.status === "failed";
  const isBusy = action !== null;

  return (
    <div className="page">
      <Link href="/threads" className="btn btn-ghost btn-sm -ml-2 mb-2"><ArrowLeft size={15} /> Fios de Intenção</Link>
      <PageHeader
        eyebrow="Fio de Intenção"
        title={thread.title}
        description={thread.description || thread.objective}
        actions={
          <>
            <button type="button" className="btn btn-secondary btn-icon" onClick={() => { setLoading(true); void load(); }} disabled={isBusy} aria-label="Atualizar fio" title="Atualizar">
              <RefreshCw size={16} />
            </button>
            {showApprove ? (
              <button type="button" className="btn btn-primary" onClick={() => void runAction("approve", pendingSensitive?.id)} disabled={isBusy}>
                {action === "approve" ? <Spinner size={15} /> : <ShieldCheck size={16} />} Aprovar e continuar
              </button>
            ) : null}
            {showResume ? (
              <button type="button" className="btn btn-primary" onClick={() => void runAction("resume")} disabled={isBusy}>
                {action === "resume" ? <Spinner size={15} /> : <Play size={16} />} {thread.status === "failed" ? "Tentar novamente" : "Retomar execução"}
              </button>
            ) : null}
            {canCancel ? (
              <button type="button" className="btn btn-danger" onClick={() => setCancelOpen(true)} disabled={isBusy}>
                <Square size={14} /> Cancelar
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBanner message={error || actionError} onRetry={() => { setLoading(true); void load(); }} />

      <section className="card card-pad mb-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={threadTone(thread.status)}>{threadLabel(thread.status)}</Badge>
              <span className="font-mono text-[11px] text-[var(--faint)]">id {thread.id.slice(0, 8)}</span>
              {thread.projectId ? (
                <Link href={`/projects/${thread.projectId}`} className="badge badge-violet transition-opacity hover:opacity-80">Abrir projeto <ArrowUpRight size={12} /></Link>
              ) : null}
            </div>
            <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-3">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">Objetivo</div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[var(--text-soft)]">{thread.objective}</p>
            </div>
          </div>
          <div className="grid flex-none grid-cols-2 gap-2 sm:w-[220px]">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Progresso</div>
              <div className="mt-0.5 font-mono text-[15px] font-bold text-[var(--text)]">{thread.completedSteps}/{thread.totalSteps} · {thread.progress}%</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Atualizado</div>
              <div className="mt-0.5 text-[12px] font-semibold text-[var(--text)]">{formatRelative(thread.updatedAt)}</div>
            </div>
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-3)]">
          <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))] transition-[width] duration-500" style={{ width: `${thread.progress}%` }} />
        </div>
        <dl className="mt-3 grid gap-x-6 sm:grid-cols-2">
          <div className="kv-row"><dt>Criado</dt><dd>{formatDate(thread.createdAt, true)}</dd></div>
          <div className="kv-row"><dt>Concluído</dt><dd>{thread.completedAt ? formatDate(thread.completedAt, true) : "—"}</dd></div>
        </dl>
      </section>

      {thread.status === "awaiting_approval" ? (
        <div className="notice notice-warn mb-5">
          <Lock size={17} className="mt-0.5 flex-none" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Aprovação humana necessária</div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed">
              A etapa {pendingSensitive ? <strong>“{pendingSensitive.title}”</strong> : "seguinte"} é uma operação sensível e não foi executada. Revise os dados da etapa e aprove para continuar. Você pode cancelar o fio se não quiser prosseguir.
            </p>
            {pendingSensitive ? (
              <div className="mt-2.5 rounded-lg border border-[color-mix(in_srgb,var(--warning)_25%,transparent)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[11.5px] text-[var(--text-soft)]">
                Ferramenta: {pendingSensitive.toolId}<br />
                Entrada: {JSON.stringify(pendingSensitive.toolInput).slice(0, 300)}
              </div>
            ) : null}
            {pendingSensitive ? (
              <button type="button" className="btn btn-primary btn-sm mt-3" onClick={() => void runAction("approve", pendingSensitive.id)} disabled={isBusy}>
                {action === "approve" ? <Spinner size={14} /> : <ShieldCheck size={14} />} Aprovar esta etapa e continuar
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {thread.status === "failed" ? (
        <div className="notice notice-danger mb-5">
          <CircleAlert size={17} className="mt-0.5 flex-none" />
          <div>
            <div className="font-semibold">A execução falhou</div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed">As etapas já concluídas foram preservadas. Use “Tentar novamente” para reexecutar apenas as etapas que falharam, ou cancele o fio.</p>
          </div>
        </div>
      ) : null}

      {thread.status === "cancelled" ? (
        <div className="notice mb-5">
          <Square size={16} className="mt-0.5 flex-none" />
          <div>
            <div className="font-semibold">Fio cancelado</div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--muted)]">As etapas pendentes foram canceladas e os resultados já registrados continuam visíveis. Um fio cancelado não pode ser retomado; crie um novo fio.</p>
          </div>
        </div>
      ) : null}

      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="section-title">Etapas e comprovação</h2>
        <span className="font-mono text-[11px] text-[var(--faint)]">{steps.length} etapa(s)</span>
      </div>

      {steps.length ? (
        <ol className="space-y-3">
          {steps.map((step) => {
            const deps = step.dependsOn.map((id) => byId.get(id)).filter(Boolean) as ThreadStep[];
            const pendingApproval = step.status === "pending" && step.requiresApproval && !step.approvedAt;
            return (
              <li key={step.id} className={`card p-4 md:p-5 ${pendingApproval ? "border-[color-mix(in_srgb,var(--warning)_35%,transparent)]" : ""}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <span className={`grid h-9 w-9 flex-none place-items-center rounded-xl border font-mono text-[12px] font-bold ${step.status === "completed" ? "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]" : step.status === "failed" ? "border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] text-[var(--danger)]" : pendingApproval ? "border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] text-[var(--warning)]" : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]"}`}>
                    {step.status === "completed" ? <Check size={16} /> : step.status === "running" ? <Spinner size={14} /> : pendingApproval ? <Lock size={14} /> : String(step.position + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14.5px] font-bold tracking-[-0.01em] text-[var(--text)]">{step.title}</h3>
                      <Badge tone={stepTone(step.status)}>{stepLabel(step.status)}</Badge>
                      {step.requiresApproval ? <Badge tone="amber">operação sensível</Badge> : null}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-soft)]">{step.description}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[var(--muted)]">
                      <span className="font-semibold text-[var(--text-soft)]">{step.agentName}</span>
                      {step.toolId ? <span className="badge badge-gray font-mono !text-[10.5px]">{step.toolId}</span> : <span>sem ferramenta externa</span>}
                      {step.approvedAt ? <span className="inline-flex items-center gap-1 text-[var(--success)]"><ShieldCheck size={13} /> aprovada {formatRelative(step.approvedAt)}</span> : null}
                      {step.finishedAt ? <span>{formatDate(step.finishedAt, true)}</span> : null}
                    </div>
                    {deps.length ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--faint)]">
                        Depende de:
                        {deps.map((dep) => (
                          <span key={dep.id} className={`badge ${dep.status === "completed" ? "badge-green" : "badge-gray"} !min-h-[20px] !text-[10.5px]`}>
                            {dep.status === "completed" ? <Check size={11} /> : <Clock size={11} />} {String(dep.position + 1).padStart(2, "0")} · {dep.title.slice(0, 38)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2 text-[11px] text-[var(--faint)]">Sem dependências · primeira etapa do fluxo</div>
                    )}
                  </div>
                </div>

                {pendingApproval ? (
                  <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[color-mix(in_srgb,var(--warning)_25%,transparent)] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[var(--warning)]">Aguardando sua aprovação</div>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-soft)]">Esta operação não foi executada. Aprovar permite que o agente a execute com exatamente esta entrada.</p>
                      <pre className="code-block mt-2 !max-h-[120px] !py-2 !text-[11px]">{JSON.stringify(step.toolInput, null, 2)}</pre>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm flex-none" onClick={() => void runAction("approve", step.id)} disabled={isBusy}>
                      {action === "approve" ? <Spinner size={14} /> : <ShieldCheck size={14} />} Aprovar e executar
                    </button>
                  </div>
                ) : null}

                {step.error ? (
                  <div className="notice notice-danger mt-3 text-[12.5px]">
                    <CircleAlert size={15} className="mt-0.5 flex-none" />
                    <span className="break-words">{step.error}</span>
                  </div>
                ) : null}

                {step.result ? (
                  <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">Resultado comprovado</span>
                      {(step.result.toolsUsed ?? []).map((tool) => <span key={tool} className="badge badge-gray font-mono !text-[10.5px]">{tool}</span>)}
                      {step.result.limitations?.length ? <span className="text-[11px] text-[var(--muted)]">{step.result.limitations.length} limitação(ões) declarada(s)</span> : null}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-soft)]">{step.result.summary}</p>
                    {step.result.limitations?.length ? (
                      <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-[var(--faint)]">
                        {step.result.limitations.map((limitation, i) => <li key={i}>Limitação: {limitation}</li>)}
                      </ul>
                    ) : null}
                    <details className="group mt-3">
                      <summary className="cursor-pointer text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--text)]">Ver dados e comprovação técnica</summary>
                      <div className="mt-2 space-y-2">
                        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-[var(--faint)]">
                          {step.result.agentExecutionId ? <span>execução do agente: {step.result.agentExecutionId.slice(0, 8)}</span> : null}
                          {step.result.completedAt ? <span>concluída em {formatDate(step.result.completedAt, true)}</span> : null}
                        </div>
                        <pre className="code-block !max-h-[300px]">{JSON.stringify(step.result.data ?? {}, null, 2)}</pre>
                      </div>
                    </details>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState icon={Workflow} title="Este fio não tem etapas" text="O planejamento não gerou etapas. Crie um novo fio com um objetivo mais específico." action={<Link href="/threads" className="btn btn-secondary btn-sm">Voltar aos fios</Link>} />
      )}

      <Modal open={cancelOpen} onClose={() => { if (!isBusy) setCancelOpen(false); }} title="Cancelar Fio de Intenção" subtitle="As etapas pendentes serão canceladas e os resultados já registrados permanecem visíveis. Um fio cancelado não pode ser retomado.">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-soft)]">
          Cancelar <strong className="text-[var(--text)]">{thread.title}</strong>? Se quiser continuar depois, será necessário criar um novo fio.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setCancelOpen(false)} disabled={isBusy}>Manter fio</button>
          <button type="button" className="btn btn-danger" onClick={() => void runAction("cancel")} disabled={isBusy}>{action === "cancel" ? <Spinner size={15} /> : <Square size={14} />} Cancelar fio</button>
        </div>
      </Modal>
    </div>
  );
}
