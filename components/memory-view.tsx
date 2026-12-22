"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BrainCircuit, Pencil, Plus, RefreshCw, Search, Trash2, TriangleAlert } from "lucide-react";
import { Badge, EmptyState, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { layerLabel, layerTone } from "@/components/status";
import { api, errorMessage, formatRelative } from "@/lib/client";

interface MemoryRecord {
  id: string;
  layer: "short_term" | "long_term" | "operational";
  kind: string;
  content: string;
  source: string;
  importance: number;
  accessCount: number;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type LayerFilter = "all" | "short_term" | "long_term" | "operational";

const LAYERS: { key: LayerFilter; label: string; description: string; tone: "blue" | "violet" | "amber" | "gray" }[] = [
  { key: "short_term", label: "Curto prazo", description: "Contexto recente das conversas, com expiração automática em 7 dias.", tone: "blue" },
  { key: "long_term", label: "Longo prazo", description: "Preferências, fatos e conhecimentos que você pediu para guardar.", tone: "violet" },
  { key: "operational", label: "Operacional", description: "Resultados de fios, etapas e execuções anteriores.", tone: "amber" },
];

const EMPTY_STATS: Record<LayerFilter, number> = { all: 0, short_term: 0, long_term: 0, operational: 0 };

export function MemoryView() {
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({ ...EMPTY_STATS });
  const [layer, setLayer] = useState<LayerFilter>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemoryRecord | null>(null);
  const [content, setContent] = useState("");
  const [kind, setKind] = useState("note");
  const [importance, setImportance] = useState(3);
  const [formLayer, setFormLayer] = useState<LayerFilter>("long_term");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<MemoryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearScope, setClearScope] = useState<LayerFilter>("short_term");
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async (nextLayer: LayerFilter = layer) => {
    setError(null);
    try {
      const data = await api<{ memories: MemoryRecord[]; stats: Record<string, number> }>(`/api/memory?layer=${nextLayer}`);
      setMemories(data.memories);
      setStats(data.stats);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [layer]);

  useEffect(() => {
    // Carga assíncrona a cada mudança de camada.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(layer);
  }, [layer, load]);

  function changeLayer(next: LayerFilter) {
    setLoading(true);
    setLayer(next);
  }

  function openCreate() {
    setEditing(null);
    setContent("");
    setKind("note");
    setImportance(3);
    setFormLayer(layer === "all" ? "long_term" : layer);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(memory: MemoryRecord) {
    setEditing(memory);
    setContent(memory.content);
    setKind(memory.kind);
    setImportance(memory.importance);
    setFormLayer(memory.layer);
    setFormError(null);
    setModalOpen(true);
  }

  async function saveMemory(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    if (content.trim().length < 2) {
      setFormError("O conteúdo precisa ter pelo menos 2 caracteres.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/memory/${encodeURIComponent(editing.id)}`, {
          method: "PATCH",
          body: { content: content.trim(), kind: kind.trim() || "note", importance },
        });
        setSuccess("Memória atualizada.");
      } else {
        const data = await api<{ deduplicated: boolean }>("/api/memory", {
          method: "POST",
          body: { content: content.trim(), kind: kind.trim() || "note", importance, layer: formLayer === "all" ? "long_term" : formLayer },
        });
        setSuccess(data.deduplicated ? "Já existia um registro igual nesta camada; ele foi atualizado sem duplicar." : "Memória salva.");
      }
      setModalOpen(false);
      await load(layer);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api(`/api/memory/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      setDeleteTarget(null);
      setSuccess("Memória excluída.");
      await load(layer);
    } catch (err) {
      setError(errorMessage(err));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function confirmClear() {
    if (clearing) return;
    setClearing(true);
    try {
      const data = await api<{ removed: number }>(`/api/memory?layer=${clearScope}`, { method: "DELETE" });
      setClearOpen(false);
      setSuccess(`${data.removed} memória(s) removida(s)${clearScope === "all" ? "" : ` da camada ${layerLabel(clearScope)}`}.`);
      if (layer !== "all" && clearScope !== "all" && layer !== clearScope) {
        // filtro atual não mudou
      }
      await load(layer);
    } catch (err) {
      setError(errorMessage(err));
      setClearOpen(false);
    } finally {
      setClearing(false);
    }
  }

  const filtered = query.trim()
    ? memories.filter((m) => `${m.content} ${m.kind} ${m.source}`.toLowerCase().includes(query.trim().toLowerCase()))
    : memories;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Conhecimento persistente"
        title="Memória"
        description="Três camadas independentes, persistidas no banco e isoladas por conta. A memória continua disponível após reinicializar a aplicação."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => { setLoading(true); void load(layer); }}>
              <RefreshCw size={15} /> Atualizar
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} /> Adicionar memória
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(layer); }} />
      {success ? (
        <div className="notice notice-success mb-4" role="status">
          <span className="flex-1">{success}</span>
          <button type="button" onClick={() => setSuccess(null)} className="text-[11.5px] underline underline-offset-2">fechar</button>
        </div>
      ) : null}

      <div className="mb-5 grid gap-3 md:grid-cols-3">
        {LAYERS.map((item) => {
          const active = layer === item.key;
          return (
            <button key={item.key} type="button" onClick={() => changeLayer(active ? "all" : item.key)} className={`card card-hover p-4 text-left transition-colors ${active ? "!border-[color-mix(in_srgb,var(--accent)_45%,transparent)] !bg-[color-mix(in_srgb,var(--accent)_7%,var(--surface))]" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <Badge tone={item.tone}>{item.label}</Badge>
                <span className="stat-value !text-[24px]">{stats[item.key] ?? 0}</span>
              </div>
              <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--muted)]">{item.description}</p>
              {item.key === "short_term" ? <p className="mt-2 text-[11px] text-[var(--faint)]">Limite: 60 registros · expiração automática</p> : null}
              {item.key === "long_term" ? <p className="mt-2 text-[11px] text-[var(--faint)]">Limite: 500 registros · deduplicação por conteúdo</p> : null}
              {item.key === "operational" ? <p className="mt-2 text-[11px] text-[var(--faint)]">Limite: 300 registros · resultados de execuções</p> : null}
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="subnav" role="tablist" aria-label="Filtro de camada">
          {(["all", "short_term", "long_term", "operational"] as LayerFilter[]).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={layer === key} data-active={layer === key} onClick={() => changeLayer(key)}>
              {key === "all" ? "Todas" : layerLabel(key)}
              <span className="font-mono text-[10.5px] opacity-70">{key === "all" ? stats.total ?? memories.length : stats[key] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-[230px]">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input className="input input-sm !h-9 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar nesta lista..." aria-label="Filtrar memórias" />
          </div>
          <button type="button" className="btn btn-secondary btn-sm !h-9" onClick={() => { setClearScope(layer === "all" ? "short_term" : layer); setClearOpen(true); }}>
            <Trash2 size={14} /> Limpar...
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <LoadingBlock key={i} lines={4} />)}</div>
      ) : filtered.length ? (
        <div className="space-y-3">
          {filtered.map((memory) => (
            <article key={memory.id} className="card p-4 md:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={layerTone(memory.layer)}>{layerLabel(memory.layer)}</Badge>
                  <span className="badge badge-gray font-mono !text-[10.5px]">{memory.kind}</span>
                  <span className="inline-flex items-center gap-0.5" aria-label={`Importância ${memory.importance} de 5`} title={`Importância ${memory.importance} de 5`}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className={`h-1.5 w-3 rounded-full ${n <= memory.importance ? "bg-[var(--accent-strong)]" : "bg-[var(--surface-3)]"}`} />
                    ))}
                  </span>
                  <span className="text-[11px] text-[var(--faint)]">importância {memory.importance}/5</span>
                </div>
                <div className="flex flex-none items-center gap-1">
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => openEdit(memory)} aria-label="Editar memória" title="Editar">
                    <Pencil size={15} />
                  </button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm !text-[var(--danger)]" onClick={() => setDeleteTarget(memory)} aria-label="Excluir memória" title="Excluir">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[var(--text-soft)]">{memory.content}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--faint)]">
                <span>fonte: {memory.source}</span>
                <span>atualizada {formatRelative(memory.updatedAt)}</span>
                <span>{memory.accessCount} acesso(s)</span>
                {memory.expiresAt ? <span>expira {formatRelative(memory.expiresAt)}</span> : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={BrainCircuit}
          title={query ? "Nenhuma memória corresponde ao filtro" : "Nenhuma memória nesta camada"}
          text={query ? "Tente outro termo de busca ou limpe o filtro de texto." : "Use o chat para guardar informações (“lembre que ...”) ou adicione uma memória manualmente. Fios de Intenção gravam resultados na camada operacional."}
          action={!query ? <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Plus size={15} /> Adicionar memória</button> : undefined}
        />
      )}

      <Modal open={modalOpen} onClose={() => { if (!saving) setModalOpen(false); }} title={editing ? "Editar memória" : "Adicionar memória"} subtitle="Conteúdo idêntico na mesma camada é atualizado em vez de duplicado.">
        <form onSubmit={saveMemory}>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
          <div className="field">
            <label className="label" htmlFor="memory-content">Conteúdo</label>
            <textarea id="memory-content" className="textarea !min-h-[140px]" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Ex.: Prefiro relatórios objetivos, com números antes do texto." maxLength={20_000} required autoFocus />
            <p className="hint">{content.length.toLocaleString("pt-BR")} de 20.000 caracteres.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {!editing ? (
              <div className="field !mb-0">
                <label className="label" htmlFor="memory-layer">Camada</label>
                <select id="memory-layer" className="select" value={formLayer === "all" ? "long_term" : formLayer} onChange={(e) => setFormLayer(e.target.value as LayerFilter)}>
                  <option value="long_term">Longo prazo</option>
                  <option value="short_term">Curto prazo</option>
                  <option value="operational">Operacional</option>
                </select>
              </div>
            ) : (
              <div className="field !mb-0">
                <div className="label">Camada</div>
                <div className="input flex items-center !bg-[var(--surface-2)]"><Badge tone={layerTone(editing.layer)}>{layerLabel(editing.layer)}</Badge></div>
                <p className="hint">A camada não muda ao editar.</p>
              </div>
            )}
            <div className="field !mb-0">
              <label className="label" htmlFor="memory-kind">Classificação</label>
              <input id="memory-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value.replace(/[^a-zA-Z0-9_]/g, "_"))} placeholder="note, preference, project..." maxLength={40} />
            </div>
          </div>
          <div className="field mt-4">
            <label className="label" htmlFor="memory-importance">Importância: {importance}/5</label>
            <input id="memory-importance" type="range" min={1} max={5} step={1} value={importance} onChange={(e) => setImportance(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            <p className="hint">A importância influencia a busca por relevância, mas não impede a recuperação.</p>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <Spinner size={15} /> : <BrainCircuit size={15} />} {editing ? "Salvar alterações" : "Salvar memória"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => { if (!deleting) setDeleteTarget(null); }} title="Excluir memória" subtitle="A informação será removida permanentemente e não será mais usada em consultas contextuais.">
        <p className="whitespace-pre-wrap break-words rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 text-[13px] leading-relaxed text-[var(--text-soft)]">{deleteTarget?.content}</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmDelete()} disabled={deleting}>{deleting ? <Spinner size={15} /> : <Trash2 size={15} />} Excluir memória</button>
        </div>
      </Modal>

      <Modal open={clearOpen} onClose={() => { if (!clearing) setClearOpen(false); }} title="Limpar memórias" subtitle="Esta ação é irreversível. Projetos, fios e conversas não são afetados.">
        <div className="field">
          <label className="label" htmlFor="clear-scope">O que deseja remover?</label>
          <select id="clear-scope" className="select" value={clearScope} onChange={(e) => setClearScope(e.target.value as LayerFilter)}>
            <option value="short_term">Somente curto prazo ({stats.short_term ?? 0})</option>
            <option value="long_term">Somente longo prazo ({stats.long_term ?? 0})</option>
            <option value="operational">Somente operacional ({stats.operational ?? 0})</option>
            <option value="all">Todas as camadas ({stats.total ?? memories.length})</option>
          </select>
        </div>
        {clearScope === "all" ? (
          <div className="notice notice-warn text-[12.5px]">
            <TriangleAlert size={16} className="mt-0.5 flex-none" />
            <span>Todas as memórias da sua conta serão apagadas, incluindo preferências guardadas e resultados operacionais.</span>
          </div>
        ) : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setClearOpen(false)} disabled={clearing}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmClear()} disabled={clearing}>{clearing ? <Spinner size={15} /> : <Trash2 size={15} />} Limpar memórias</button>
        </div>
      </Modal>
    </div>
  );
}
