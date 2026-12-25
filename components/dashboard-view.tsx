"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  BrainCircuit,
  Cpu,
  FolderKanban,
  MessageSquare,
  Plus,
  RefreshCw,
  Workflow,
} from "lucide-react";
import type { DashboardData } from "@/core/dashboard";
import { Badge, EmptyState, ErrorBanner, LoadingBlock, PageHeader, Spinner } from "@/components/ui";
import { AGENT_ROLE_SHORT, threadLabel, threadTone } from "@/components/status";
import { api, errorMessage, formatRelative } from "@/lib/client";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Boa noite";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function activityHref(action: string, resourceId: string | null): string | null {
  if (!resourceId) return null;
  if (action.startsWith("thread.")) return `/threads/${resourceId}`;
  if (action.startsWith("project.")) return `/projects/${resourceId}`;
  return null;
}

export function DashboardView() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api<DashboardData>("/api/dashboard");
      setData(result);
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

  const firstName = data?.user?.name?.split(/\s+/)[0] ?? "";

  return (
    <div className="page">
      <PageHeader
        eyebrow="Visão geral"
        title={data ? `${greeting()}, ${firstName}` : "Dashboard"}
        description="Estado real do seu workspace: projetos, Fios de Intenção, memória, agentes e motor local."
        actions={
          <>
            <Link href="/chat" className="btn btn-primary">
              <MessageSquare size={16} /> Abrir chat
            </Link>
            <Link href="/threads" className="btn btn-secondary">
              <Workflow size={16} /> Fios de Intenção
            </Link>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(); }} />

      {loading ? (
        <div className="space-y-4">
          <div className="skeleton h-[86px] w-full rounded-[18px]" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[112px] rounded-[18px]" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
            <LoadingBlock lines={5} />
            <LoadingBlock lines={5} />
          </div>
        </div>
      ) : null}

      {!loading && data ? (
        <div className="space-y-4 md:space-y-5">
          <section className="card card-pad flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl border border-[color-mix(in_srgb,var(--success)_28%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]">
                <Cpu size={19} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-bold text-[var(--text)]">Motor local ativo</span>
                  <Badge tone="green">
                    <span className="live-dot" /> orvyx-local-v1
                  </Badge>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                  Determinístico, sem chave de API obrigatória · banco {data.engine.database} · schema v{data.engine.schemaVersion}/{data.engine.schemaLatest}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <Badge tone="gray">Padrão: {data.engine.defaultProvider === "auto" ? "automático (adaptativo)" : data.engine.defaultProvider}</Badge>
              {data.engine.externalActive.length ? (
                <Badge tone="violet">{data.engine.externalActive.length} provedor(es) externo(s) ativo(s)</Badge>
              ) : (
                <Link href="/providers" className="badge badge-gray transition-colors hover:text-[var(--text)]">
                  Nenhum provedor externo · configurar
                </Link>
              )}
              <button type="button" onClick={() => void load()} className="btn btn-ghost btn-sm btn-icon" aria-label="Atualizar dashboard" title="Atualizar">
                <RefreshCw size={15} />
              </button>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                label: "Projetos ativos",
                value: data.stats.projects.active,
                note: `${data.stats.projects.archived} arquivado(s) · ${data.stats.projects.total} no total`,
                icon: FolderKanban,
                href: "/projects",
              },
              {
                label: "Fios ativos",
                value: data.stats.threads.active,
                note: data.stats.threads.awaitingApproval > 0 ? `${data.stats.threads.awaitingApproval} aguardando aprovação` : `${data.stats.threads.completed} concluído(s)`,
                icon: Workflow,
                href: "/threads",
                highlight: data.stats.threads.awaitingApproval > 0,
              },
              {
                label: "Memórias",
                value: data.stats.memories.total,
                note: `${data.stats.memories.long_term} longo prazo · ${data.stats.memories.short_term} curto`,
                icon: BrainCircuit,
                href: "/memory",
              },
              {
                label: "Execuções de agentes",
                value: data.stats.executions.total,
                note: `${data.stats.executions.last24h} nas últimas 24 h`,
                icon: Bot,
                href: "/agents",
              },
            ].map((item) => (
              <Link key={item.label} href={item.href} className="card card-hover group block p-4 md:p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className={`grid h-9 w-9 place-items-center rounded-xl border ${item.highlight ? "border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] text-[var(--warning)]" : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]"}`}>
                    <item.icon size={17} />
                  </span>
                  <ArrowUpRight size={15} className="text-[var(--faint)] transition-colors group-hover:text-[var(--accent-strong)]" />
                </div>
                <div className="mt-4 stat-value">{item.value}</div>
                <div className="stat-label">{item.label}</div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--muted)]">{item.note}</p>
              </Link>
            ))}
          </section>

          <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:items-start">
            <div className="min-w-0 space-y-4 md:space-y-5">
              <section className="card card-pad">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">Fios de Intenção recentes</h2>
                    <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Tarefas, etapas e aprovações em andamento.</p>
                  </div>
                  <Link href="/threads" className="btn btn-ghost btn-sm">
                    Ver todos <ArrowRight size={14} />
                  </Link>
                </div>
                {data.threads.length ? (
                  <div className="space-y-2.5">
                    {data.threads.map((thread) => (
                      <Link key={thread.id} href={`/threads/${thread.id}`} className="inset card-hover block p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="line-clamp-1 text-[13.5px] font-semibold text-[var(--text)]">{thread.title}</div>
                            <div className="mt-1 text-[11.5px] text-[var(--muted)]">
                              {thread.completedSteps}/{thread.totalSteps} etapa(s) · atualizado {formatRelative(thread.updatedAt)}
                            </div>
                          </div>
                          <Badge tone={threadTone(thread.status)}>{threadLabel(thread.status)}</Badge>
                        </div>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]">
                          <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))] transition-[width]" style={{ width: `${thread.progress}%` }} />
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={Workflow}
                    title="Nenhum fio de intenção ainda"
                    text="Peça no chat: “crie um plano para criar um projeto de controle financeiro”. As etapas aparecem aqui com dependências e aprovações."
                    action={
                      <Link href="/chat" className="btn btn-secondary btn-sm">
                        <Plus size={14} /> Criar pelo chat
                      </Link>
                    }
                  />
                )}
              </section>

              <section className="card card-pad">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">Projetos</h2>
                    <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Workspace de iniciativas, arquivos e histórico.</p>
                  </div>
                  <Link href="/projects" className="btn btn-ghost btn-sm">
                    Ver todos <ArrowRight size={14} />
                  </Link>
                </div>
                {data.projects.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {data.projects.map((project) => (
                      <Link key={project.id} href={`/projects/${project.id}`} className="inset card-hover block p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                            <FolderKanban size={15} />
                          </span>
                          <Badge tone={project.status === "archived" ? "gray" : "green"}>{project.status === "archived" ? "Arquivado" : "Ativo"}</Badge>
                        </div>
                        <div className="mt-3 truncate text-[13.5px] font-semibold text-[var(--text)]">{project.name}</div>
                        <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[var(--muted)]">{project.description || "Sem descrição."}</p>
                        <div className="mt-2.5 text-[11px] text-[var(--faint)]">
                          {project.fileCount ?? 0} arquivo(s) · {project.threadCount ?? 0} fio(s) · {formatRelative(project.updatedAt)}
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={FolderKanban}
                    title="Nenhum projeto ainda"
                    text="Crie um projeto manualmente ou peça no chat: “criar projeto Controle Financeiro”."
                    action={
                      <Link href="/projects" className="btn btn-secondary btn-sm">
                        <Plus size={14} /> Novo projeto
                      </Link>
                    }
                  />
                )}
              </section>
            </div>

            <div className="min-w-0 space-y-4 md:space-y-5">
              <section className="card card-pad">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">Agentes ativos</h2>
                    <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">{data.stats.agentsActiveLast24h} agente(s) executaram nas últimas 24 h.</p>
                  </div>
                  <Link href="/agents" className="btn btn-ghost btn-sm">
                    Ver todos <ArrowRight size={14} />
                  </Link>
                </div>
                <div className="space-y-1.5">
                  {data.agents
                    .slice()
                    .sort((a, b) => b.stats.total - a.stats.total || a.id.localeCompare(b.id))
                    .slice(0, 6)
                    .map((agent) => (
                      <Link key={agent.id} href="/agents" className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-[var(--surface-2)]">
                        <span className="grid h-8 w-8 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[10px] font-extrabold tracking-wide" style={{ color: agent.accent }}>
                          {agent.name.slice(0, 2)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px] font-semibold text-[var(--text)]">{agent.name}</div>
                          <div className="truncate text-[11px] text-[var(--muted)]">{AGENT_ROLE_SHORT[agent.id] ?? agent.role} · {agent.stats.lastAt ? formatRelative(agent.stats.lastAt) : "sem execuções"}</div>
                        </div>
                        <span className="font-mono text-[12px] font-semibold text-[var(--text-soft)]">{agent.stats.total}</span>
                      </Link>
                    ))}
                </div>
              </section>

              <section className="card card-pad">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">Atividade recente</h2>
                    <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">Registro de ações no workspace.</p>
                  </div>
                  <Activity size={16} className="text-[var(--muted)]" />
                </div>
                {data.activity.length ? (
                  <ol className="space-y-0.5">
                    {data.activity.slice(0, 7).map((item) => {
                      const href = activityHref(item.action, item.resourceId);
                      const content = (
                        <>
                          <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent-strong)]" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-semibold text-[var(--text)]">{item.title}</span>
                            <span className="mt-0.5 block truncate text-[11.5px] text-[var(--muted)]">
                              {item.detail ? `${item.detail} · ` : ""}
                              {formatRelative(item.createdAt)}
                            </span>
                          </span>
                        </>
                      );
                      return (
                        <li key={item.id}>
                          {href ? (
                            <Link href={href} className="flex items-start gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-[var(--surface-2)]">
                              {content}
                            </Link>
                          ) : (
                            <div className="flex items-start gap-2.5 px-2 py-2">{content}</div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-6 text-center text-[12.5px] leading-relaxed text-[var(--muted)]">
                    Sem atividade registrada ainda. Crie um projeto ou converse com a ORVYX para começar.
                  </p>
                )}
              </section>

              {data.conversations.length ? (
                <section className="card card-pad">
                  <div className="section-head">
                    <h2 className="section-title">Conversas recentes</h2>
                    <Link href="/chat" className="btn btn-ghost btn-sm">
                      Abrir chat <ArrowRight size={14} />
                    </Link>
                  </div>
                  <div className="space-y-1">
                    {data.conversations.map((conversation) => (
                      <Link key={conversation.id} href={`/chat?c=${conversation.id}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-[var(--surface-2)]">
                        <MessageSquare size={15} className="flex-none text-[var(--muted)]" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold text-[var(--text)]">{conversation.title}</span>
                          <span className="block text-[11px] text-[var(--muted)]">
                            {conversation.messageCount ?? 0} mensagem(ns) · {formatRelative(conversation.updatedAt)}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DashboardFallback() {
  return (
    <div className="page flex items-center justify-center">
      <Spinner size={20} />
    </div>
  );
}
