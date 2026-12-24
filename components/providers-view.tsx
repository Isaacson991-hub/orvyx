"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, CircleAlert, Cloud, Cpu, KeyRound, Plug, RefreshCw, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { Badge, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { providerStatusLabel, providerTone } from "@/components/status";
import { api, errorMessage, formatRelative } from "@/lib/client";

interface ProviderStatus {
  id: string;
  name: string;
  tagline: string;
  requiresKey: boolean;
  keyHint: string;
  enabled: boolean;
  available: boolean;
  hasKey: boolean;
  model: string;
  baseUrl: string;
  isDefault: boolean;
  lastTestedAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  status: string;
}

interface TestState {
  loading?: boolean;
  ok?: boolean;
  message?: string;
  latencyMs?: number;
}

interface RoutingProviderSummary {
  provider: string;
  attempts: number;
  successes: number;
  failures: number;
  successRate: number | null;
  qualityAvg: number | null;
  avgLatencyMs: number | null;
  errorRate: number | null;
  estimatedCostUsd: number | null;
  tokensTotal: number;
  consecutiveFailures: number;
  coolingDown: boolean;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  neutral: boolean;
}

interface RoutingDecision {
  id: string;
  strategy: string;
  category: string;
  complexity: string;
  requested: string;
  selectedProvider: string;
  status: string;
  durationMs: number;
  estimatedCostUsd: number | null;
  attempts: { provider: string; providerName: string; status: string; durationMs: number; error?: string | null; reason?: string | null }[];
  createdAt: string;
}

interface RoutingAnalytics {
  providers: RoutingProviderSummary[];
  recentDecisions: RoutingDecision[];
  totals: { decisions: number; attempts: number; estimatedCostUsd: number };
}

const PROVIDER_NAMES: Record<string, string> = { auto: "Automático (adaptativo)", local: "Motor local ORVYX", gemini: "Google Gemini", groq: "Groq", openrouter: "OpenRouter" };
const CATEGORY_NAMES: Record<string, string> = {
  programming: "Programação",
  math_science: "Matemática e ciências",
  philosophy_reasoning: "Filosofia e raciocínio",
  writing_creativity: "Escrita e criatividade",
  document_analysis: "Documentos",
  research_explanation: "Pesquisa e explicações",
  planning_productivity: "Planejamento",
  general_conversation: "Conversa geral",
  technology_business: "Tecnologia e negócios",
  data_analysis: "Análise de dados",
};

function formatCost(cost: number | null): string {
  if (cost === null || !Number.isFinite(cost)) return "não disponível";
  if (cost === 0) return "US$ 0";
  if (cost < 0.01) return `US$ ${cost.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `US$ ${cost.toFixed(4)}`;
}

function ProviderGlyph({ id }: { id: string }) {
  if (id === "local") return <Cpu size={19} />;
  if (id === "gemini") return <Sparkles size={19} />;
  if (id === "groq") return <Wifi size={19} />;
  return <Cloud size={19} />;
}

export function ProvidersView() {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [defaultProvider, setDefaultProvider] = useState("auto");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [testStates, setTestStates] = useState<Record<string, TestState>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [routing, setRouting] = useState<RoutingAnalytics | null>(null);

  const [configProvider, setConfigProvider] = useState<ProviderStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [clearKey, setClearKey] = useState(false);
  const [makeDefault, setMakeDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [data, routingData] = await Promise.all([
        api<{ defaultProvider: string; providers: ProviderStatus[] }>("/api/providers"),
        api<RoutingAnalytics>("/api/routing").catch(() => null),
      ]);
      setProviders(data.providers);
      setDefaultProvider(data.defaultProvider);
      if (routingData) setRouting(routingData);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openConfig(provider: ProviderStatus) {
    setConfigProvider(provider);
    setApiKey("");
    setModel(provider.model);
    setEnabled(provider.enabled);
    setClearKey(false);
    setMakeDefault(provider.isDefault);
    setFormError(null);
  }

  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    if (!configProvider || saving) return;
    setFormError(null);
    if (clearKey && apiKey.trim()) {
      setFormError("Escolha entre informar uma nova chave ou remover a chave atual.");
      return;
    }
    if (enabled && clearKey) {
      setFormError("Não é possível manter o provedor ativo ao remover a chave. Desative-o primeiro.");
      return;
    }
    if (enabled && !configProvider.hasKey && !apiKey.trim()) {
      setFormError("Informe uma chave de API para ativar este provedor.");
      return;
    }
    if (apiKey.trim() && apiKey.trim().length < 8) {
      setFormError("A chave de API parece curta demais. Verifique o valor colado.");
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = { enabled, model: model.trim() };
      if (apiKey.trim()) body.apiKey = apiKey.trim();
      if (clearKey) body.clearKey = true;
      if (makeDefault && !configProvider.isDefault) body.isDefault = true;
      if (!makeDefault && configProvider.isDefault) body.isDefault = false;
      await api(`/api/providers/${encodeURIComponent(configProvider.id)}`, { method: "PUT", body });
      setConfigProvider(null);
      setSuccess(`Configuração de ${configProvider.name} salva. A chave nunca é devolvida ao navegador.`);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(provider: ProviderStatus) {
    if (busyId) return;
    if (!provider.hasKey && !provider.enabled) {
      openConfig(provider);
      return;
    }
    setBusyId(provider.id);
    setError(null);
    setSuccess(null);
    try {
      await api(`/api/providers/${encodeURIComponent(provider.id)}`, { method: "PUT", body: { enabled: !provider.enabled } });
      setSuccess(provider.enabled ? `${provider.name} desativado. O motor local continua disponível.` : `${provider.name} ativado.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function makeProviderDefault(provider: ProviderStatus) {
    if (busyId) return;
    setBusyId(provider.id);
    setError(null);
    setSuccess(null);
    try {
      if (provider.id === "local") {
        await api("/api/settings", { method: "PUT", body: { defaultProvider: "local" } });
        setSuccess("Motor local definido como provedor padrão.");
      } else {
        await api(`/api/providers/${encodeURIComponent(provider.id)}`, { method: "PUT", body: { isDefault: true } });
        setSuccess(`${provider.name} definido como provedor padrão para as respostas.`);
      }
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function restoreAutoDefault() {
    if (busyId) return;
    setBusyId("auto");
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { defaultProvider: "auto" } });
      setSuccess("Modo automático restaurado: o Smart Router escolhe o motor mais adequado a cada tarefa.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function testConnection(provider: ProviderStatus) {
    if (testStates[provider.id]?.loading) return;
    setTestStates((prev) => ({ ...prev, [provider.id]: { loading: true } }));
    try {
      const data = await api<{ result: { ok: boolean; message: string; latencyMs: number } }>(`/api/providers/${encodeURIComponent(provider.id)}/test`, { method: "POST" });
      setTestStates((prev) => ({ ...prev, [provider.id]: { loading: false, ok: data.result.ok, message: data.result.message, latencyMs: data.result.latencyMs } }));
      await load();
    } catch (err) {
      setTestStates((prev) => ({ ...prev, [provider.id]: { loading: false, ok: false, message: errorMessage(err) } }));
    }
  }

  const local = providers.find((p) => p.id === "local");
  const external = providers.filter((p) => p.id !== "local");

  return (
    <div className="page">
      <PageHeader
        eyebrow="Integrações opcionais"
        title="Provedores"
        description="O motor local é sempre o núcleo. Gemini, Groq e OpenRouter são opcionais e podem responder a qualquer categoria; o Smart Router escolhe o motor mais adequado para cada solicitação."
        actions={
          <>
            <Link href="/chat" className="btn btn-secondary"><MessageSquareIcon /> Abrir chat</Link>
            <button type="button" className="btn btn-secondary" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Atualizar</button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(); }} />
      {success ? (
        <div className="notice notice-success mb-4" role="status">
          <Check size={16} className="mt-0.5 flex-none" />
          <span className="flex-1">{success}</span>
          <button type="button" onClick={() => setSuccess(null)} className="text-[11.5px] underline underline-offset-2">fechar</button>
        </div>
      ) : null}

      <div className="mb-5 grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="card card-pad">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--muted)]">
            <Plug size={15} className="text-[var(--accent-strong)]" />
            Motor padrão nas configurações:
            <Badge tone="violet">{PROVIDER_NAMES[defaultProvider] ?? defaultProvider}</Badge>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
            “Automático” usa o Smart Router: pontua o motor local e todos os provedores ativos para cada tarefa e escolhe o mais adequado, sem bloquear nenhum provedor por categoria. Em falha ou resultado inadequado, outro provedor elegível assume; o motor local é sempre a última rede de segurança. A chave só é usada por provedores ativos.
          </p>
          {defaultProvider !== "auto" ? (
            <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => void restoreAutoDefault()} disabled={busyId !== null}>
              {busyId === "auto" ? <Spinner size={14} /> : null} Restaurar modo automático
            </button>
          ) : null}
        </div>
        <div className="card card-pad">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={17} className="mt-0.5 flex-none text-[var(--success)]" />
            <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">
              Chaves são criptografadas com AES-256-GCM no servidor usando <code className="font-mono text-[11.5px] text-[var(--text-soft)]">ORVYX_ENCRYPTION_KEY</code> e nunca voltam ao navegador. Ao usar um provedor externo, o texto da mensagem, até 10 turnos recentes e trechos de memória relevante são enviados a ele.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <LoadingBlock key={i} lines={5} />)}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {local ? (
            <article className="card card-pad border-[color-mix(in_srgb,var(--success)_28%,transparent)] md:col-span-2">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl border border-[color-mix(in_srgb,var(--success)_28%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]">
                    <ProviderGlyph id="local" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-extrabold tracking-[-0.015em] text-[var(--text)]">{local.name}</h2>
                      <Badge tone="green"><span className="live-dot" /> sempre disponível</Badge>
                      {defaultProvider === "local" ? <Badge tone="violet">padrão</Badge> : null}
                    </div>
                    <p className="mt-1.5 max-w-[640px] text-[13px] leading-relaxed text-[var(--text-soft)]">{local.tagline}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="badge badge-gray font-mono !text-[10.5px]">{local.model}</span>
                      <span className="badge badge-gray !text-[10.5px]">sem internet</span>
                      <span className="badge badge-gray !text-[10.5px]">sem chave de API</span>
                      <span className="badge badge-gray !text-[10.5px]">sem custo por token</span>
                    </div>
                    <p className="mt-3 text-[12px] leading-relaxed text-[var(--muted)]">
                      Executa matemática, CSV, JSON, análise estática de código, documentos, memória, projetos, Fios de Intenção e as 17 ferramentas registradas. Não gera texto livre — e diz isso quando necessário.
                    </p>
                  </div>
                </div>
                <div className="flex flex-none flex-wrap items-center gap-2">
                  {defaultProvider === "local" ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void restoreAutoDefault()} disabled={busyId !== null}>
                      {busyId === "auto" ? <Spinner size={14} /> : null} Usar modo automático
                    </button>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void makeProviderDefault(local)} disabled={busyId !== null || defaultProvider === "auto"}>
                      {busyId === "local" ? <Spinner size={14} /> : <Check size={14} />} Tornar padrão
                    </button>
                  )}
                </div>
              </div>
            </article>
          ) : null}

          {external.map((provider) => {
            const test = testStates[provider.id];
            const busy = busyId === provider.id;
            return (
              <article key={provider.id} className="card card-pad flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--accent-strong)]">
                      <ProviderGlyph id={provider.id} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text)]">{provider.name}</h2>
                        {provider.isDefault ? <Badge tone="violet">padrão</Badge> : null}
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">{provider.tagline}</p>
                    </div>
                  </div>
                  <Badge tone={providerTone(provider.status, provider.enabled, provider.hasKey)}>{providerStatusLabel(provider.status, provider.enabled, provider.hasKey)}</Badge>
                </div>

                <dl className="mt-4">
                  <div className="kv-row"><dt>Modelo</dt><dd className="font-mono text-[11.5px] font-normal">{provider.model}</dd></div>
                  <div className="kv-row"><dt>Chave de API</dt><dd>{provider.hasKey ? "Configurada e criptografada" : "Não configurada"}</dd></div>
                  <div className="kv-row">
                    <dt>Último teste</dt>
                    <dd>
                      {provider.lastTestedAt ? (
                        <span className={provider.lastStatus === "ok" ? "text-[var(--success)]" : "text-[var(--danger)]"}>
                          {provider.lastStatus === "ok" ? "Conexão OK" : "Falhou"} · {formatRelative(provider.lastTestedAt)}
                        </span>
                      ) : "Ainda não testado"}
                    </dd>
                  </div>
                </dl>

                {!provider.hasKey ? (
                  <p className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-[12px] leading-relaxed text-[var(--muted)]">
                    Opcional. Configure uma chave para habilitar este provedor. O motor local não depende dele.
                  </p>
                ) : null}

                {test && !test.loading && test.message ? (
                  <div className={`notice mt-3 text-[12.5px] ${test.ok ? "notice-success" : "notice-danger"}`}>
                    {test.ok ? <Check size={15} className="mt-0.5 flex-none" /> : <CircleAlert size={15} className="mt-0.5 flex-none" />}
                    <span className="break-words">{test.message}{test.latencyMs !== undefined ? ` (${test.latencyMs} ms)` : ""}</span>
                  </div>
                ) : null}
                {provider.lastStatus === "error" && provider.lastError && !test?.message ? (
                  <div className="notice notice-danger mt-3 text-[12.5px]">
                    <CircleAlert size={15} className="mt-0.5 flex-none" />
                    <span className="break-words">{provider.lastError}</span>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-1 flex-col justify-end">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openConfig(provider)}>
                      <KeyRound size={14} /> Configurar
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void testConnection(provider)} disabled={!provider.hasKey || Boolean(test?.loading)} title={!provider.hasKey ? "Configure uma chave antes de testar" : "Testar conexão com o provedor"}>
                      {test?.loading ? <Spinner size={14} /> : <Wifi size={14} />} Testar conexão
                    </button>
                    {provider.hasKey || provider.enabled ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void toggleEnabled(provider)} disabled={busy || busyId !== null}>
                        {busy ? <Spinner size={14} /> : null} {provider.enabled ? "Desativar" : "Ativar"}
                      </button>
                    ) : null}
                    {provider.available && !provider.isDefault ? (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void makeProviderDefault(provider)} disabled={busy || busyId !== null}>
                        {busy ? <Spinner size={14} /> : null} Tornar padrão
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section className="mt-5 card card-pad">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="section-title !mb-0">Desempenho observado e roteamento</h2>
            <p className="mt-1 max-w-[760px] text-[12.5px] leading-relaxed text-[var(--muted)]">
              Indicadores começam neutros e só mudam com execuções reais. O Smart Router usa esses dados, a afinidade declarada, o custo estimado, a janela de contexto e a disponibilidade. Nenhum provedor é bloqueado por assunto: todos são elegíveis para todas as categorias.
            </p>
          </div>
          <Badge tone="violet">{routing ? `${routing.totals.decisions} decisão(ões) registrada(s)` : "sem histórico"}</Badge>
        </div>
        {routing ? (
          <>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {routing.providers.map((p) => (
                <div key={p.provider} className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-bold text-[var(--text)]">{PROVIDER_NAMES[p.provider] ?? p.provider}</span>
                    {p.neutral ? (
                      <span className="badge badge-gray !min-h-[20px] !px-2 !text-[10px]">neutro</span>
                    ) : p.coolingDown ? (
                      <span className="badge badge-amber !min-h-[20px] !px-2 !text-[10px]">em espera curta</span>
                    ) : (
                      <span className="badge badge-green !min-h-[20px] !px-2 !text-[10px]">observado</span>
                    )}
                  </div>
                  {p.neutral ? (
                    <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--muted)]">Sem execuções observadas. Os indicadores ficam neutros até o primeiro resultado real.</p>
                  ) : (
                    <dl className="mt-2">
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Tentativas</dt><dd>{p.attempts}</dd></div>
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Taxa de sucesso</dt><dd>{Math.round((p.successRate ?? 0) * 100)}%</dd></div>
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Qualidade média</dt><dd>{Math.round((p.qualityAvg ?? 0) * 100)}%</dd></div>
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Latência média</dt><dd>{p.avgLatencyMs !== null ? `${p.avgLatencyMs} ms` : "—"}</dd></div>
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Taxa de erro</dt><dd>{Math.round((p.errorRate ?? 0) * 100)}%</dd></div>
                      <div className="kv-row !py-1.5 !text-[11.5px]"><dt>Custo observado</dt><dd>{formatCost(p.estimatedCostUsd)}</dd></div>
                    </dl>
                  )}
                  {p.lastError ? <p className="mt-2 break-words text-[10.5px] leading-relaxed text-[var(--warning)]">Última falha: {p.lastError}</p> : null}
                </div>
              ))}
            </div>
            <div className="mt-4">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Últimas decisões de roteamento</div>
              {routing.recentDecisions.length ? (
                <div className="space-y-1.5">
                  {routing.recentDecisions.slice(0, 8).map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-[11.5px] text-[var(--muted)]">
                      <span className="font-semibold text-[var(--text-soft)]">{PROVIDER_NAMES[d.selectedProvider] ?? d.selectedProvider}</span>
                      <span className="badge badge-gray !min-h-[20px] !px-2 !text-[10px]">{d.strategy === "local_first" ? "Local First" : d.strategy === "single" ? "Provedor único" : "Adaptativo"}</span>
                      <span>{CATEGORY_NAMES[d.category] ?? d.category}</span>
                      <span>{d.attempts.length} tentativa(s)</span>
                      <span className="font-mono">{d.durationMs} ms</span>
                      <span>{d.status === "completed" ? "concluído" : d.status === "completed_with_fallback" ? "concluído com fallback" : d.status === "completed_with_limitations" ? "com limitações" : "falhou"}</span>
                      {d.estimatedCostUsd !== null ? <span>{formatCost(d.estimatedCostUsd)}</span> : null}
                      <span className="ml-auto text-[10.5px] text-[var(--faint)]">{formatRelative(d.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-[var(--muted)]">Nenhuma decisão registrada ainda. Envie uma mensagem no chat para gerar dados reais.</p>
              )}
            </div>
          </>
        ) : (
          <p className="text-[12px] text-[var(--muted)]">Não foi possível carregar os dados de roteamento agora.</p>
        )}
      </section>

      <div className="mt-5 card card-pad flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">
          Sem chave configurada? O modo local continua funcionando por completo para tarefas determinísticas. Para conversa aberta, configure um provedor ou use o próprio motor local, que explica seus limites.
        </p>
        <Link href="/chat" className="btn btn-secondary btn-sm flex-none">Ir para o chat <ArrowRight size={14} /></Link>
      </div>

      <Modal open={Boolean(configProvider)} onClose={() => { if (!saving) setConfigProvider(null); }} title={`Configurar ${configProvider?.name ?? "provedor"}`} subtitle="A chave é enviada por HTTPS e criptografada no servidor. Por segurança, ela nunca é exibida de volta.">
        {configProvider ? (
          <form onSubmit={saveConfig}>
            {formError ? <div className="form-error" role="alert">{formError}</div> : null}
            <div className="field">
              <label className="label" htmlFor="provider-key">Chave de API</label>
              <input
                id="provider-key"
                type="password"
                className="input font-mono !text-[12.5px]"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={configProvider.hasKey ? "Chave salva · deixe vazio para manter" : configProvider.keyHint || "Cole a chave de API"}
                autoComplete="new-password"
                spellCheck={false}
                disabled={clearKey}
              />
              <p className="hint">{configProvider.keyHint} A chave fica apenas no servidor, criptografada. Ela não aparece em respostas da API nem em logs.</p>
            </div>
            {configProvider.hasKey ? (
              <label className="checkbox-row mb-4">
                <input type="checkbox" checked={clearKey} onChange={(e) => { setClearKey(e.target.checked); if (e.target.checked) { setEnabled(false); setMakeDefault(false); } }} />
                <span>Remover a chave salva deste provedor (ele será desativado)</span>
              </label>
            ) : null}
            <div className="field">
              <label className="label" htmlFor="provider-model">Modelo</label>
              <input id="provider-model" className="input font-mono !text-[12.5px]" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Ex.: gemini-2.5-flash" maxLength={120} />
              <p className="hint">Os nomes de modelos mudam com o tempo. Verifique o nome disponível na documentação do provedor e no resultado do teste de conexão.</p>
            </div>
            <label className="checkbox-row mb-2.5">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>Ativar este provedor para qualquer categoria de solicitação</span>
            </label>
            <label className="checkbox-row mb-4">
              <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} disabled={!enabled} />
              <span>Usar como provedor padrão nas configurações</span>
            </label>
            <div className="notice text-[12px]">
              <ShieldCheck size={15} className="mt-0.5 flex-none text-[var(--success)]" />
              <span>O endpoint oficial do provedor é fixo. Não é possível apontar para outra URL, o que evita envio de chaves a servidores desconhecidos.</span>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-secondary" onClick={() => setConfigProvider(null)} disabled={saving}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <Spinner size={15} /> : <KeyRound size={15} />} Salvar configuração</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

function MessageSquareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
    </svg>
  );
}
