"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, RefreshCw, ShieldCheck, Workflow } from "lucide-react";
import { Badge, EmptyState, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { threadLabel, threadTone } from "@/components/status";
import { api, errorMessage, formatRelative } from "@/lib/client";

interface ThreadSummary {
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
}

type FilterKey = "all" | "active" | "awaiting_approval" | "completed" | "failed" | "cancelled";

const FILTERS: { key: FilterKey; label: string; match: (status: string) => boolean }[] = [
  { key: "all", label: "Todos", match: () => true },
  { key: "active", label: "Ativos", match: (s) => ["pending", "planning", "running"].includes(s) },
  { key: "awaiting_approval", label: "Aguardando aprovação", match: (s) => s === "awaiting_approval" },
  { key: "completed", label: "Concluídos", match: (s) => s === "completed" },
  { key: "failed", label: "Falhos", match: (s) => s === "failed" },
  { key: "cancelled", label: "Cancelados", match: (s) => s === "cancelled" },
];

const EXAMPLES = [
  "criar um projeto de controle financeiro pessoal",
  "criar um projeto de site para uma cafeteria",
  "pesquisar na memória o que sei sobre meus projetos",
  "organizar um plano para lançar um produto digital",
];

export function ThreadsView() {
  const router = useRouter();
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api<{ threads: ThreadSummary[] }>("/api/threads");
      setThreads(data.threads);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga inicial assíncrona dos fios.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const currentFilter = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const visible = threads.filter((thread) => currentFilter.match(thread.status));
  const countFor = (key: FilterKey) => threads.filter((thread) => (FILTERS.find((f) => f.key === key)?.match ?? (() => true))(thread.status)).length;

  function openCreate(preset?: string) {
    setTitle("");
    setObjective(preset ?? "");
    setFormError(null);
    setModalOpen(true);
  }

  async function createThread(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setFormError(null);
    if (objective.trim().length < 3) {
      setFormError("Descreva o objetivo com pelo menos 3 caracteres.");
      return;
    }
    setCreating(true);
    try {
      const data = await api<{ thread: ThreadSummary }>("/api/threads", {
        method: "POST",
        body: { objective: objective.trim(), ...(title.trim() ? { title: title.trim() } : {}) },
      });
      setModalOpen(false);
      router.push(`/threads/${data.thread.id}`);
    } catch (err) {
      setFormError(errorMessage(err));
      setCreating(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Planejamento e execução"
        title="Fios de Intenção"
        description="Objetivo → Planejamento → Distribuição → Execução → Revisão → Resultado. Cada fio tem etapas, dependências, estado, resultados e histórico. Operações sensíveis exigem aprovação humana."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => { setLoading(true); void load(); }}>
              <RefreshCw size={15} /> Atualizar
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openCreate()}>
              <Plus size={16} /> Novo fio
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(); }} />

      <div className="mb-5 flex flex-col gap-3">
        <div className="subnav" role="tablist" aria-label="Filtro de fios">
          {FILTERS.map((item) => (
            <button key={item.key} type="button" role="tab" aria-selected={filter === item.key} data-active={filter === item.key} onClick={() => setFilter(item.key)}>
              {item.label}
              <span className="font-mono text-[10.5px] opacity-70">{countFor(item.key)}</span>
            </button>
          ))}
        </div>
        <div className="notice notice-info text-[12.5px]">
          <ShieldCheck size={16} className="mt-0.5 flex-none text-[var(--accent-strong)]" />
          <span>
            Nenhuma etapa é marcada como concluída sem um resultado verificável. Criação ou arquivamento de projeto dentro de um fio param em <strong>Aguardando aprovação</strong> até você autorizar.
          </span>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <LoadingBlock key={i} lines={4} />)}</div>
      ) : visible.length ? (
        <div className="space-y-3">
          {visible.map((thread) => (
            <Link key={thread.id} href={`/threads/${thread.id}`} className="card card-hover block p-4 md:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text)]">{thread.title}</h2>
                    <Badge tone={threadTone(thread.status)}>{threadLabel(thread.status)}</Badge>
                    {thread.projectId ? <Badge tone="gray">vinculado a projeto</Badge> : null}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--muted)]">{thread.objective}</p>
                </div>
                <div className="flex flex-none items-center gap-2 text-[11.5px] text-[var(--faint)] sm:flex-col sm:items-end sm:gap-1">
                  <span>atualizado {formatRelative(thread.updatedAt)}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-soft)]">Abrir fio <ArrowUpRight size={13} /></span>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                  <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))] transition-[width]" style={{ width: `${thread.progress}%` }} />
                </div>
                <span className="flex-none font-mono text-[11px] text-[var(--muted)]">{thread.completedSteps}/{thread.totalSteps} etapas · {thread.progress}%</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Workflow}
          title={threads.length ? "Nenhum fio neste filtro" : "Nenhum fio de intenção ainda"}
          text={threads.length ? "Escolha outro filtro para ver os fios existentes." : "Crie um fio para transformar um objetivo em etapas verificáveis. Você também pode pedir no chat: “crie um plano para criar um projeto de controle financeiro”."}
          action={<button type="button" className="btn btn-primary btn-sm" onClick={() => openCreate(EXAMPLES[0])}><Plus size={15} /> Criar primeiro fio</button>}
        />
      )}

      <Modal open={modalOpen} onClose={() => { if (!creating) setModalOpen(false); }} title="Novo Fio de Intenção" subtitle="O ESTRATEGISTA decompõe o objetivo em etapas com dependências. O NÚCLEO distribui os agentes e a execução começa imediatamente; operações sensíveis param para sua aprovação.">
        <form onSubmit={createThread}>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
          <div className="field">
            <label className="label" htmlFor="thread-title">Título <span className="font-normal text-[var(--faint)]">(opcional)</span></label>
            <input id="thread-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Lançamento do produto digital" maxLength={100} />
          </div>
          <div className="field">
            <label className="label" htmlFor="thread-objective">Objetivo</label>
            <textarea id="thread-objective" className="textarea" value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Descreva o resultado que você quer alcançar. Ex.: criar um projeto de controle financeiro pessoal" minLength={3} maxLength={2500} required autoFocus />
            <p className="hint">Para analisar CSV, código ou documentos em um fio, use o chat e anexe o conteúdo junto ao pedido de plano.</p>
          </div>
          <div className="mb-4">
            <div className="label">Exemplos</div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((example) => (
                <button key={example} type="button" onClick={() => setObjective(example)} className="badge badge-gray max-w-full whitespace-normal text-left transition-colors hover:text-[var(--text)]">
                  {example}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={creating}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={creating}>{creating ? <Spinner size={15} /> : <Workflow size={15} />} {creating ? "Planejando e executando..." : "Criar e executar"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
