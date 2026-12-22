"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Archive, ArchiveRestore, ArrowLeft, ArrowUpRight, Code2, Eye, File, FileText, History, Pencil, Plus, Table2, Trash2, Upload, Workflow } from "lucide-react";
import { Badge, CopyButton, EmptyState, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { threadLabel, threadTone } from "@/components/status";
import { api, errorMessage, formatBytes, formatDate, formatRelative } from "@/lib/client";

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

interface ProjectFileSummary {
  id: string;
  name: string;
  kind: string;
  sizeBytes: number;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

interface FileDetail extends Omit<ProjectFileSummary, "preview"> {
  projectId: string;
  content: string;
}

interface ThreadSummary {
  id: string;
  title: string;
  status: string;
  completedSteps: number;
  totalSteps: number;
  progress: number;
  updatedAt: string;
}

interface Activity {
  id: string;
  action: string;
  createdAt: string;
  metadata: Record<string, unknown>;
}

interface DetailData {
  project: Project;
  files: ProjectFileSummary[];
  threads: ThreadSummary[];
  activity: Activity[];
}

const ACTIVITY_LABELS: Record<string, string> = {
  "project.create": "Projeto criado",
  "project.update": "Projeto atualizado",
  "project.archive": "Projeto arquivado",
  "project.unarchive": "Projeto reativado",
  "project.file.add": "Arquivo adicionado",
  "project.file.delete": "Arquivo removido",
};

const KINDS: { value: string; label: string }[] = [
  { value: "", label: "Detectar pelo nome do arquivo" },
  { value: "text", label: "Texto" },
  { value: "markdown", label: "Markdown / documento" },
  { value: "csv", label: "CSV / dados tabulares" },
  { value: "json", label: "JSON" },
  { value: "code", label: "Código" },
];

function FileIcon({ kind }: { kind: string }) {
  if (kind === "csv") return <Table2 size={17} />;
  if (kind === "code") return <Code2 size={17} />;
  if (kind === "json" || kind === "markdown") return <FileText size={17} />;
  return <File size={17} />;
}

export function ProjectDetail({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [data, setData] = useState<DetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [archiving, setArchiving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [fileOpen, setFileOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [fileKind, setFileKind] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [savingFile, setSavingFile] = useState(false);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerFile, setViewerFile] = useState<FileDetail | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [fileToDelete, setFileToDelete] = useState<ProjectFileSummary | null>(null);
  const [deletingFile, setDeletingFile] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api<DetailData>(`/api/projects/${encodeURIComponent(projectId)}`);
      setData(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    // Carga inicial assíncrona do projeto.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function openEdit() {
    if (!data) return;
    setEditName(data.project.name);
    setEditDescription(data.project.description);
    setEditError(null);
    setEditOpen(true);
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (savingEdit) return;
    setEditError(null);
    if (editName.trim().length < 2) {
      setEditError("O nome precisa ter pelo menos 2 caracteres.");
      return;
    }
    setSavingEdit(true);
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: { name: editName.trim(), description: editDescription.trim() } });
      setEditOpen(false);
      await load();
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  }

  async function toggleArchive() {
    if (!data || archiving) return;
    setArchiving(true);
    setError(null);
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: { archived: data.project.status !== "archived" } });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setArchiving(false);
    }
  }

  async function confirmDeleteProject() {
    if (deleting) return;
    setDeleting(true);
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
      router.push("/projects");
    } catch (err) {
      setError(errorMessage(err));
      setDeleteOpen(false);
      setDeleting(false);
    }
  }

  function openAddFile() {
    setFileName("");
    setFileKind("");
    setFileContent("");
    setFileError(null);
    setFileOpen(true);
  }

  async function addFile(event: FormEvent) {
    event.preventDefault();
    if (savingFile) return;
    setFileError(null);
    if (!fileName.trim()) {
      setFileError("Informe um nome para o arquivo.");
      return;
    }
    if (/[\\/]/.test(fileName) || fileName.includes("..")) {
      setFileError("O nome do arquivo não pode conter caminhos.");
      return;
    }
    if (!fileContent.trim()) {
      setFileError("O arquivo está vazio. Cole o conteúdo para guardar.");
      return;
    }
    if (fileContent.length > 300_000) {
      setFileError("O arquivo excede o limite de 300 mil caracteres.");
      return;
    }
    setSavingFile(true);
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/files`, {
        method: "POST",
        body: { name: fileName.trim(), content: fileContent, ...(fileKind ? { kind: fileKind } : {}) },
      });
      setFileOpen(false);
      await load();
    } catch (err) {
      setFileError(errorMessage(err));
    } finally {
      setSavingFile(false);
    }
  }

  async function openViewer(file: ProjectFileSummary) {
    setViewerOpen(true);
    setViewerLoading(true);
    setViewerFile(null);
    setViewerError(null);
    try {
      const result = await api<{ file: FileDetail }>(`/api/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(file.id)}`);
      setViewerFile(result.file);
    } catch (err) {
      setViewerError(errorMessage(err));
    } finally {
      setViewerLoading(false);
    }
  }

  async function confirmDeleteFile() {
    if (!fileToDelete || deletingFile) return;
    setDeletingFile(true);
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileToDelete.id)}`, { method: "DELETE" });
      setFileToDelete(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setFileToDelete(null);
    } finally {
      setDeletingFile(false);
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

  if (!data) {
    return (
      <div className="page">
        <Link href="/projects" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft size={15} /> Projetos
        </Link>
        <div className="mt-5">
          <ErrorBanner message={error ?? "Projeto não encontrado."} onRetry={() => { setLoading(true); void load(); }} />
        </div>
      </div>
    );
  }

  const { project, files, threads, activity } = data;
  const archived = project.status === "archived";

  return (
    <div className="page">
      <Link href="/projects" className="btn btn-ghost btn-sm -ml-2 mb-2">
        <ArrowLeft size={15} /> Projetos
      </Link>
      <PageHeader
        eyebrow="Projeto"
        title={project.name}
        description={project.description || "Sem descrição. Use Editar para adicionar contexto ao projeto."}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={openEdit}>
              <Pencil size={15} /> Editar
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void toggleArchive()} disabled={archiving}>
              {archiving ? <Spinner size={15} /> : archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
              {archived ? "Reativar" : "Arquivar"}
            </button>
            <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteOpen(true)} aria-label="Excluir projeto" title="Excluir projeto">
              <Trash2 size={16} />
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={() => void load()} />

      <div className="card card-pad mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={archived ? "gray" : "green"}>{archived ? "Arquivado" : "Ativo"}</Badge>
          <Badge tone="gray">{files.length} arquivo(s)</Badge>
          <Badge tone="gray">{threads.length} fio(s) de intenção</Badge>
          {archived && project.archivedAt ? <span className="text-[11.5px] text-[var(--muted)]">arquivado em {formatDate(project.archivedAt, true)}</span> : null}
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <div className="kv-row"><dt>Criado</dt><dd>{formatDate(project.createdAt, true)}</dd></div>
          <div className="kv-row"><dt>Última atualização</dt><dd>{formatDate(project.updatedAt, true)}</dd></div>
          <div className="kv-row sm:col-span-2"><dt>Identificador</dt><dd className="font-mono text-[11.5px] font-normal text-[var(--muted)]">{project.id}</dd></div>
        </dl>
        <p className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--muted)]">
          Para gerar um blueprint e um Fio de Intenção para este projeto, use o chat: “crie um plano para criar um projeto {project.name}”. Operações sensíveis em fios exigem sua aprovação.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] lg:items-start">
        <section className="card card-pad">
          <div className="section-head">
            <div>
              <h2 className="section-title">Arquivos e dados</h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Textos, CSV, JSON e código guardados no banco, isolados por conta.</p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openAddFile}>
              <Upload size={14} /> Adicionar
            </button>
          </div>
          {files.length ? (
            <ul className="space-y-2">
              {files.map((file) => (
                <li key={file.id} className="inset p-3.5">
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                      <FileIcon kind={file.kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13px] font-semibold text-[var(--text)]">{file.name}</span>
                        <span className="badge badge-gray !text-[10.5px]">{file.kind}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--faint)]">{formatBytes(file.sizeBytes)} · {formatDate(file.updatedAt, true)}</div>
                      <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[var(--muted)]">{file.preview || "Arquivo vazio."}</p>
                    </div>
                    <div className="flex flex-none flex-col gap-1 sm:flex-row">
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => void openViewer(file)} aria-label={`Ver ${file.name}`} title="Ver conteúdo">
                        <Eye size={15} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm !text-[var(--danger)]" onClick={() => setFileToDelete(file)} aria-label={`Excluir ${file.name}`} title="Excluir arquivo">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={FileText} title="Nenhum arquivo ainda" text="Adicione um CSV, JSON, documento ou trecho de código. Arquivos ficam disponíveis para consulta e análise." action={<button type="button" className="btn btn-secondary btn-sm" onClick={openAddFile}><Plus size={14} /> Adicionar arquivo</button>} />
          )}
        </section>

        <div className="space-y-4 md:space-y-5">
          <section className="card card-pad">
            <div className="section-head">
              <div>
                <h2 className="section-title">Fios de Intenção</h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Fluxos vinculados a este projeto.</p>
              </div>
              <Link href="/threads" className="btn btn-ghost btn-sm">Ver todos <ArrowUpRight size={14} /></Link>
            </div>
            {threads.length ? (
              <div className="space-y-2">
                {threads.map((thread) => (
                  <Link key={thread.id} href={`/threads/${thread.id}`} className="inset card-hover block p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 text-[13px] font-semibold text-[var(--text)]">{thread.title}</span>
                      <Badge tone={threadTone(thread.status)}>{threadLabel(thread.status)}</Badge>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                        <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))]" style={{ width: `${thread.progress}%` }} />
                      </div>
                      <span className="font-mono text-[11px] text-[var(--muted)]">{thread.completedSteps}/{thread.totalSteps}</span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState icon={Workflow} title="Nenhum fio vinculado" text="Crie fios pelo chat ou pela página Fios de Intenção. Você pode associá-los a este projeto pela API ou criando um novo fio de projeto." />
            )}
          </section>

          <section className="card card-pad">
            <div className="section-head">
              <div>
                <h2 className="section-title">Histórico do projeto</h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Últimas alterações registradas.</p>
              </div>
              <History size={16} className="text-[var(--muted)]" />
            </div>
            {activity.length ? (
              <ol className="space-y-0.5">
                {activity.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 px-2 py-2">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent-strong)]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold text-[var(--text)]">{ACTIVITY_LABELS[item.action] ?? item.action}</div>
                      <div className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                        {typeof item.metadata?.name === "string" ? `${item.metadata.name} · ` : ""}
                        {formatRelative(item.createdAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-5 text-center text-[12.5px] text-[var(--muted)]">Sem eventos registrados.</p>
            )}
          </section>
        </div>
      </div>

      {/* Editar projeto */}
      <Modal open={editOpen} onClose={() => { if (!savingEdit) setEditOpen(false); }} title="Editar projeto">
        <form onSubmit={saveEdit}>
          {editError ? <div className="form-error" role="alert">{editError}</div> : null}
          <div className="field">
            <label className="label" htmlFor="edit-project-name">Nome</label>
            <input id="edit-project-name" className="input" value={editName} onChange={(e) => setEditName(e.target.value)} minLength={2} maxLength={80} required autoFocus />
          </div>
          <div className="field">
            <label className="label" htmlFor="edit-project-description">Descrição</label>
            <textarea id="edit-project-description" className="textarea" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} maxLength={2000} />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(false)} disabled={savingEdit}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={savingEdit}>{savingEdit ? <Spinner size={15} /> : null} Salvar alterações</button>
          </div>
        </form>
      </Modal>

      {/* Adicionar arquivo */}
      <Modal open={fileOpen} onClose={() => { if (!savingFile) setFileOpen(false); }} title="Adicionar arquivo" subtitle="Conteúdo de texto guardado no banco. Limite de 300 mil caracteres por arquivo." wide>
        <form onSubmit={addFile}>
          {fileError ? <div className="form-error" role="alert">{fileError}</div> : null}
          <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
            <div className="field !mb-0">
              <label className="label" htmlFor="file-name">Nome do arquivo</label>
              <input id="file-name" className="input" value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="Ex.: vendas.csv" maxLength={120} required autoFocus />
            </div>
            <div className="field !mb-0">
              <label className="label" htmlFor="file-kind">Tipo</label>
              <select id="file-kind" className="select" value={fileKind} onChange={(e) => setFileKind(e.target.value)}>
                {KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
              </select>
            </div>
          </div>
          <div className="field mt-4">
            <label className="label" htmlFor="file-content">Conteúdo</label>
            <textarea id="file-content" className="textarea !min-h-[220px] font-mono !text-[12.5px]" value={fileContent} onChange={(e) => setFileContent(e.target.value)} placeholder={"produto,categoria,preco\nTeclado,Perifericos,180\nMouse,Perifericos,90"} maxLength={300_000} required />
            <p className="hint">{fileContent.length.toLocaleString("pt-BR")} de 300.000 caracteres.</p>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setFileOpen(false)} disabled={savingFile}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={savingFile}>{savingFile ? <Spinner size={15} /> : <Upload size={15} />} Guardar arquivo</button>
          </div>
        </form>
      </Modal>

      {/* Visualizar arquivo */}
      <Modal open={viewerOpen} onClose={() => setViewerOpen(false)} title={viewerFile?.name ?? "Arquivo"} subtitle={viewerFile ? `${viewerFile.kind} · ${formatBytes(viewerFile.sizeBytes)} · ${formatDate(viewerFile.updatedAt, true)}` : undefined} wide>
        {viewerLoading ? <div className="flex items-center gap-2 py-6 text-[13px] text-[var(--muted)]"><Spinner /> Carregando arquivo...</div> : null}
        {viewerError ? <div className="form-error" role="alert">{viewerError}</div> : null}
        {viewerFile ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <CopyButton text={viewerFile.content} label="Copiar conteúdo" />
              <span className="text-[11.5px] text-[var(--muted)]">Para analisar no chat, copie o conteúdo e cole em uma mensagem (ou anexe o arquivo original).</span>
            </div>
            <pre className="code-block max-h-[52dvh] !whitespace-pre-wrap !break-words">{viewerFile.content}</pre>
          </>
        ) : null}
      </Modal>

      {/* Excluir arquivo */}
      <Modal open={Boolean(fileToDelete)} onClose={() => { if (!deletingFile) setFileToDelete(null); }} title="Excluir arquivo">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-soft)]">
          Excluir <strong className="text-[var(--text)]">{fileToDelete?.name}</strong>? O conteúdo será removido do projeto e não poderá ser recuperado.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setFileToDelete(null)} disabled={deletingFile}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmDeleteFile()} disabled={deletingFile}>{deletingFile ? <Spinner size={15} /> : <Trash2 size={15} />} Excluir arquivo</button>
        </div>
      </Modal>

      {/* Excluir projeto */}
      <Modal open={deleteOpen} onClose={() => { if (!deleting) setDeleteOpen(false); }} title="Excluir projeto" subtitle="O projeto, seus arquivos e o vínculo de fios serão removidos. Os fios continuam existindo, mas sem projeto associado.">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-soft)]">
          Tem certeza de que deseja excluir <strong className="text-[var(--text)]">{project.name}</strong>? Para apenas ocultar sem apagar, use Arquivar. Esta ação não pode ser desfeita.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setDeleteOpen(false)} disabled={deleting}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmDeleteProject()} disabled={deleting}>{deleting ? <Spinner size={15} /> : <Trash2 size={15} />} Excluir definitivamente</button>
        </div>
      </Modal>
    </div>
  );
}
