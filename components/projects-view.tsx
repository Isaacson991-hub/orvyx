"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, FolderKanban, FolderPlus, Plus, Workflow } from "lucide-react";
import { Badge, EmptyState, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { api, errorMessage, formatRelative } from "@/lib/client";

interface Project {
  id: string;
  name: string;
  description: string;
  status: "active" | "archived";
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  fileCount?: number;
  threadCount?: number;
}

type Filter = "all" | "active" | "archived";

export function ProjectsView() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async (nextFilter: Filter) => {
    setError(null);
    try {
      const data = await api<{ projects: Project[] }>(`/api/projects?status=${nextFilter}`);
      setProjects(data.projects);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga assíncrona a cada mudança de filtro.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(filter);
  }, [filter, load]);

  const counts = {
    active: projects.filter((p) => p.status === "active").length,
    archived: projects.filter((p) => p.status === "archived").length,
  };

  function changeFilter(next: Filter) {
    setLoading(true);
    setFilter(next);
  }

  async function createProject(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError("Informe um nome com pelo menos 2 caracteres.");
      return;
    }
    setCreating(true);
    try {
      const data = await api<{ project: Project }>("/api/projects", { method: "POST", body: { name: name.trim(), description: description.trim() } });
      setModalOpen(false);
      setName("");
      setDescription("");
      router.push(`/projects/${data.project.id}`);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Workspace"
        title="Projetos"
        description="Crie, organize, arquive e guarde arquivos de texto relacionados. Cada projeto tem histórico próprio e isolamento por conta."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
            <Plus size={16} /> Novo projeto
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(filter); }} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="subnav" role="tablist" aria-label="Filtro de projetos">
          {([
            ["all", "Todos"],
            ["active", `Ativos${filter === "all" ? ` (${counts.active})` : ""}`],
            ["archived", `Arquivados${filter === "all" ? ` (${counts.archived})` : ""}`],
          ] as [Filter, string][]).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={filter === value} data-active={filter === value} onClick={() => changeFilter(value)}>
              {label}
            </button>
          ))}
        </div>
        <p className="text-[12px] text-[var(--muted)]">Também é possível criar pelo chat: “criar projeto Minha Ideia”.</p>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <LoadingBlock key={i} lines={4} />)}
        </div>
      ) : projects.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <Link key={project.id} href={`/projects/${project.id}`} className="card card-hover group flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                  <FolderKanban size={19} />
                </span>
                <Badge tone={project.status === "archived" ? "gray" : "green"}>{project.status === "archived" ? "Arquivado" : "Ativo"}</Badge>
              </div>
              <h2 className="mt-4 line-clamp-2 text-[16px] font-bold tracking-[-0.015em] text-[var(--text)]">{project.name}</h2>
              <p className="mt-1.5 line-clamp-3 flex-1 text-[13px] leading-relaxed text-[var(--muted)]">{project.description || "Sem descrição. Abra o projeto para adicionar contexto e arquivos."}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--faint)]">
                <span>{project.fileCount ?? 0} arquivo(s)</span>
                <span className="inline-flex items-center gap-1"><Workflow size={12} /> {project.threadCount ?? 0} fio(s)</span>
                <span className="ml-auto">atualizado {formatRelative(project.updatedAt)}</span>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-[12.5px] font-semibold text-[var(--text-soft)]">
                Abrir projeto
                <ArrowUpRight size={15} className="text-[var(--faint)] transition-colors group-hover:text-[var(--accent-strong)]" />
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={FolderPlus}
          title={filter === "archived" ? "Nenhum projeto arquivado" : "Nenhum projeto neste filtro"}
          text={filter === "archived" ? "Projetos arquivados continuam disponíveis aqui, com arquivos e histórico preservados." : "Crie um projeto para organizar arquivos, dados e Fios de Intenção. Você também pode pedir no chat: “criar projeto Controle Financeiro”."}
          action={
            filter !== "archived" ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
                <Plus size={15} /> Novo projeto
              </button>
            ) : undefined
          }
        />
      )}

      <Modal open={modalOpen} onClose={() => { if (!creating) setModalOpen(false); }} title="Novo projeto" subtitle="O projeto nasce ativo, isolado na sua conta e com histórico de alterações.">
        <form onSubmit={createProject}>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
          <div className="field">
            <label className="label" htmlFor="project-name">
              Nome
            </label>
            <input id="project-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Controle Financeiro Pessoal" minLength={2} maxLength={80} required autoFocus />
          </div>
          <div className="field">
            <label className="label" htmlFor="project-description">
              Descrição <span className="font-normal text-[var(--faint)]">(opcional)</span>
            </label>
            <textarea id="project-description" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Objetivo, escopo e o que já se sabe sobre o projeto." maxLength={2000} />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={creating}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? <Spinner size={15} /> : <Plus size={15} />} Criar projeto
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
