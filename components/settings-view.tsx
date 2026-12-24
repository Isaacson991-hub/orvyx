"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Database, Download, KeyRound, Lock, Palette, RefreshCw, ShieldCheck, SlidersHorizontal, Trash2, TriangleAlert, User } from "lucide-react";
import { Badge, CopyButton, ErrorBanner, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { applyAppearance } from "@/components/theme-script";
import { api, errorMessage, formatDate } from "@/lib/client";

type Theme = "obsidian" | "ivory";
type Accent = "violet" | "ice" | "aurora";
type DefaultProvider = "auto" | "local" | "gemini" | "groq" | "openrouter";
type RoutingStrategy = "adaptive" | "local_first" | "single";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  createdAt: string;
}

interface Settings {
  theme: Theme;
  accent: Accent;
  reducedMotion: boolean;
  defaultProvider: DefaultProvider;
  routingStrategy: RoutingStrategy;
  memoryEnabled: boolean;
  bio: string;
  updatedAt: string;
}

interface Feedback {
  kind: "success" | "error";
  text: string;
}

const THEMES: { id: Theme; name: string; description: string; bg: string; surface: string; line: string; text: string }[] = [
  { id: "obsidian", name: "Obsidian", description: "Escuro, alto contraste, para uso prolongado.", bg: "#0b0b10", surface: "#15151d", line: "#2a2a38", text: "#e9e7f5" },
  { id: "ivory", name: "Ivory", description: "Claro, quente e legível sob luz forte.", bg: "#f5f1e8", surface: "#fffdf8", line: "#d9d0bf", text: "#231f1a" },
];

const ACCENTS: { id: Accent; name: string; color: string; description: string }[] = [
  { id: "violet", name: "Violeta", color: "#8b7cff", description: "Padrão ORVYX" },
  { id: "ice", name: "Gelo", color: "#58b8ff", description: "Azul frio" },
  { id: "aurora", name: "Aurora", color: "#3fd6b2", description: "Verde-água" },
];

const DEFAULT_PROVIDERS: { id: DefaultProvider; label: string; hint: string }[] = [
  { id: "auto", label: "Automático (roteamento adaptativo)", hint: "Escolhe entre o motor local e provedores externos ativos pela maior adequação à solicitação e pelo histórico observado. Funciona sem escolher modelo." },
  { id: "local", label: "Somente motor local ORVYX", hint: "Sempre local, sem internet e sem custo. Tarefas de texto livre ficam limitadas ao que o motor consegue reconhecer." },
  { id: "gemini", label: "Google Gemini (preferencial)", hint: "Provedor preferencial quando ativo e com chave. Em falha ou resultado inadequado, outro provedor elegível ou o motor local assume." },
  { id: "groq", label: "Groq (preferencial)", hint: "Provedor preferencial quando ativo e com chave. Em falha ou resultado inadequado, outro provedor elegível ou o motor local assume." },
  { id: "openrouter", label: "OpenRouter (preferencial)", hint: "Provedor preferencial quando ativo e com chave. Em falha ou resultado inadequado, outro provedor elegível ou o motor local assume." },
];

const ROUTING_STRATEGIES: { id: RoutingStrategy; label: string; hint: string }[] = [
  { id: "adaptive", label: "Automático (Adaptive Routing)", hint: "Padrão. Pontua motor local e provedores ativos por adequação, qualidade observada, latência, custo, contexto e disponibilidade." },
  { id: "local_first", label: "Local First", hint: "Tenta o motor local primeiro e encaminha a provedores externos quando a tarefa excede o que ele resolve com confiança." },
  { id: "single", label: "Single Provider (melhor pontuação)", hint: "Escolhe o provedor de maior pontuação como primeiro; outros elegíveis assumem apenas em falha ou resultado inadequado." },
];

export function SettingsView() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [theme, setTheme] = useState<Theme>("obsidian");
  const [accent, setAccent] = useState<Accent>("violet");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  const [defaultProvider, setDefaultProvider] = useState<DefaultProvider>("auto");
  const [routingStrategy, setRoutingStrategy] = useState<RoutingStrategy>("adaptive");
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordOk, setPasswordOk] = useState<string | null>(null);

  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const hydrate = useCallback((data: { user: UserProfile; settings: Settings }) => {
    setUser(data.user);
    setSettings(data.settings);
    setName(data.user.name);
    setBio(data.settings.bio);
    setTheme(data.settings.theme);
    setAccent(data.settings.accent);
    setReducedMotion(data.settings.reducedMotion);
    setDefaultProvider(data.settings.defaultProvider);
    setRoutingStrategy(data.settings.routingStrategy ?? "adaptive");
    setMemoryEnabled(data.settings.memoryEnabled);
    applyAppearance(data.settings.theme, data.settings.accent, data.settings.reducedMotion);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await api<{ user: UserProfile; settings: Settings }>("/api/settings");
      hydrate(data);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    // Carga inicial assíncrona das configurações.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function previewAppearance(nextTheme: Theme, nextAccent: Accent, nextReduced: boolean) {
    setTheme(nextTheme);
    setAccent(nextAccent);
    setReducedMotion(nextReduced);
    setAppearanceError(null);
    applyAppearance(nextTheme, nextAccent, nextReduced);
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (savingProfile) return;
    setProfileError(null);
    setFeedback(null);
    if (name.trim().length < 2) {
      setProfileError("O nome precisa ter pelo menos 2 caracteres.");
      return;
    }
    setSavingProfile(true);
    try {
      const data = await api<{ user: UserProfile; settings: Settings }>("/api/settings", { method: "PUT", body: { name: name.trim(), bio: bio.trim() } });
      hydrate(data);
      setFeedback({ kind: "success", text: "Perfil atualizado." });
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveAppearance(event: FormEvent) {
    event.preventDefault();
    if (savingAppearance) return;
    setAppearanceError(null);
    setFeedback(null);
    setSavingAppearance(true);
    try {
      const data = await api<{ user: UserProfile; settings: Settings }>("/api/settings", { method: "PUT", body: { theme, accent, reducedMotion } });
      hydrate(data);
      setFeedback({ kind: "success", text: "Aparência salva na conta e aplicada neste navegador." });
    } catch (err) {
      setAppearanceError(errorMessage(err));
    } finally {
      setSavingAppearance(false);
    }
  }

  async function savePreferences(event: FormEvent) {
    event.preventDefault();
    if (savingPrefs) return;
    setPrefsError(null);
    setFeedback(null);
    setSavingPrefs(true);
    try {
      const data = await api<{ user: UserProfile; settings: Settings }>("/api/settings", { method: "PUT", body: { defaultProvider, routingStrategy, memoryEnabled } });
      hydrate(data);
      setFeedback({ kind: "success", text: "Preferências salvas." });
    } catch (err) {
      setPrefsError(errorMessage(err));
    } finally {
      setSavingPrefs(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (changingPassword) return;
    setPasswordError(null);
    setPasswordOk(null);
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError("A nova senha precisa ter pelo menos 8 caracteres, combinando letras e números.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("A confirmação não corresponde à nova senha.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("A nova senha precisa ser diferente da senha atual.");
      return;
    }
    setChangingPassword(true);
    try {
      await api("/api/auth/password", { method: "POST", body: { currentPassword, newPassword } });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordOk("Senha alterada. Sua sessão atual foi renovada e as outras sessões foram encerradas.");
    } catch (err) {
      setPasswordError(errorMessage(err));
    } finally {
      setChangingPassword(false);
    }
  }

  async function generateRecovery(event: FormEvent) {
    event.preventDefault();
    if (recoveryBusy) return;
    setRecoveryError(null);
    if (!recoveryPassword) {
      setRecoveryError("Informe sua senha atual para gerar um novo código.");
      return;
    }
    setRecoveryBusy(true);
    try {
      const data = await api<{ recoveryCode: string }>("/api/auth/recovery", { method: "POST", body: { password: recoveryPassword } });
      setRecoveryCode(data.recoveryCode);
      setRecoveryPassword("");
    } catch (err) {
      setRecoveryError(errorMessage(err));
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function clearMemories() {
    if (clearing) return;
    setClearing(true);
    setFeedback(null);
    try {
      const data = await api<{ removed: number }>("/api/memory?layer=all", { method: "DELETE" });
      setClearOpen(false);
      setFeedback({ kind: "success", text: `${data.removed} memória(s) removida(s). Projetos, fios e conversas foram preservados.` });
    } catch (err) {
      setClearOpen(false);
      setFeedback({ kind: "error", text: errorMessage(err) });
    } finally {
      setClearing(false);
    }
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    if (deleting) return;
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError("Informe sua senha para confirmar a exclusão.");
      return;
    }
    setDeleting(true);
    try {
      await api("/api/account", { method: "DELETE", body: { password: deletePassword } });
      router.push("/login");
      router.refresh();
    } catch (err) {
      setDeleteError(errorMessage(err));
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="page space-y-4">
        <div className="skeleton h-5 w-32" />
        <div className="skeleton h-12 w-2/3" />
        <LoadingBlock lines={5} />
        <LoadingBlock lines={4} />
      </div>
    );
  }

  if (!user || !settings) {
    return (
      <div className="page">
        <PageHeader eyebrow="Sua conta" title="Configurações" />
        <ErrorBanner message={loadError ?? "Não foi possível carregar as configurações."} onRetry={() => { setLoading(true); void load(); }} />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Sua conta"
        title="Configurações"
        description="Perfil, aparência, preferências do motor, segurança e controle dos seus dados. Tudo é salvo na sua conta e isolado de outros usuários."
        actions={<button type="button" className="btn btn-secondary" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Recarregar</button>}
      />

      <ErrorBanner message={loadError} onRetry={() => { setLoading(true); void load(); }} />
      {feedback ? (
        <div className={`notice mb-5 ${feedback.kind === "success" ? "notice-success" : "notice-danger"}`} role={feedback.kind === "error" ? "alert" : "status"}>
          {feedback.kind === "success" ? <Check size={16} className="mt-0.5 flex-none" /> : <TriangleAlert size={16} className="mt-0.5 flex-none" />}
          <span className="flex-1">{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[11.5px] underline underline-offset-2">fechar</button>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Perfil */}
        <section className="card card-pad">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-strong)]"><User size={18} /></span>
            <div>
              <h2 className="section-title !mb-0">Perfil</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">Seu nome aparece no workspace e nas saudações do dashboard.</p>
            </div>
          </div>
          <form onSubmit={saveProfile}>
            {profileError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{profileError}</span></div> : null}
            <div className="field">
              <label className="label" htmlFor="profile-email">E-mail</label>
              <input id="profile-email" className="input" value={user.email} readOnly disabled />
              <p className="hint">O e-mail identifica a conta e não pode ser alterado por aqui.</p>
            </div>
            <div className="field">
              <label className="label" htmlFor="profile-name">Nome</label>
              <input id="profile-name" className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required autoComplete="name" />
            </div>
            <div className="field">
              <label className="label" htmlFor="profile-bio">Bio ou contexto pessoal <span className="font-normal text-[var(--faint)]">(opcional)</span></label>
              <textarea id="profile-bio" className="textarea !min-h-[84px]" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} placeholder="Ex.: Analista de dados, trabalho com relatórios semanais e prefiro respostas diretas." />
              <p className="hint">Até 400 caracteres. Serve como contexto para os agentes.</p>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--faint)]">
                <Badge tone={user.role === "admin" ? "violet" : "gray"}>{user.role}</Badge>
                <span>conta criada em {formatDate(user.createdAt, true)}</span>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingProfile}>{savingProfile ? <Spinner size={14} /> : <Check size={14} />} Salvar perfil</button>
            </div>
          </form>
        </section>

        {/* Aparência */}
        <section className="card card-pad">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-strong)]"><Palette size={18} /></span>
            <div>
              <h2 className="section-title !mb-0">Aparência</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">As mudanças são aplicadas na hora neste navegador. Salve para gravá-las na conta e aplicar em outros dispositivos.</p>
            </div>
          </div>
          <form onSubmit={saveAppearance}>
            {appearanceError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{appearanceError}</span></div> : null}
            <div className="field">
              <div className="label">Tema</div>
              <div className="grid gap-3 sm:grid-cols-2">
                {THEMES.map((item) => {
                  const active = theme === item.id;
                  return (
                    <button key={item.id} type="button" aria-pressed={active} onClick={() => previewAppearance(item.id, accent, reducedMotion)} className="rounded-xl border p-3 text-left transition-colors" style={{ borderColor: active ? "var(--accent)" : "var(--border)", background: active ? "var(--accent-soft)" : "var(--bg-elevated)" }}>
                      <span className="block overflow-hidden rounded-lg border" style={{ borderColor: item.line, background: item.bg }}>
                        <span className="flex items-center gap-1.5 px-2.5 py-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: ACCENTS.find((a) => a.id === accent)?.color ?? "#8b7cff" }} />
                          <span className="h-1.5 w-10 rounded-full" style={{ background: item.text, opacity: 0.75 }} />
                          <span className="ml-auto h-1.5 w-5 rounded-full" style={{ background: item.text, opacity: 0.25 }} />
                        </span>
                        <span className="block px-2.5 pb-2.5">
                          <span className="block h-8 rounded-md" style={{ background: item.surface, border: `1px solid ${item.line}` }} />
                        </span>
                      </span>
                      <span className="mt-2.5 flex items-center gap-2">
                        <span className="text-[13px] font-bold text-[var(--text)]">{item.name}</span>
                        {active ? <Badge tone="violet">selecionado</Badge> : null}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--muted)]">{item.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="field">
              <div className="label">Cor de destaque</div>
              <div className="grid gap-2 sm:grid-cols-3">
                {ACCENTS.map((item) => {
                  const active = accent === item.id;
                  return (
                    <button key={item.id} type="button" aria-pressed={active} onClick={() => previewAppearance(theme, item.id, reducedMotion)} className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors" style={{ borderColor: active ? "var(--accent)" : "var(--border)", background: active ? "var(--accent-soft)" : "var(--bg-elevated)" }}>
                      <span className="h-5 w-5 flex-none rounded-full ring-2 ring-offset-2 ring-offset-[var(--surface)]" style={{ background: item.color, boxShadow: active ? `0 0 0 2px var(--surface), 0 0 0 4px ${item.color}` : undefined }} />
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-semibold text-[var(--text)]">{item.name}</span>
                        <span className="block text-[10.5px] text-[var(--faint)]">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="checkbox-row mb-4">
              <input type="checkbox" checked={reducedMotion} onChange={(e) => previewAppearance(theme, accent, e.target.checked)} />
              <span>Reduzir animações e transições</span>
            </label>
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <span className="text-[11.5px] text-[var(--faint)]">{theme === settings.theme && accent === settings.accent && reducedMotion === settings.reducedMotion ? "Sem alterações pendentes." : "Alterações ainda não salvas na conta."}</span>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingAppearance}>{savingAppearance ? <Spinner size={14} /> : <Check size={14} />} Salvar aparência</button>
            </div>
          </form>
        </section>

        {/* Preferências */}
        <section className="card card-pad">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-strong)]"><SlidersHorizontal size={18} /></span>
            <div>
              <h2 className="section-title !mb-0">Preferências do motor</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">Define a estratégia de roteamento entre motor local e provedores, o provedor padrão e se a memória contextual é usada.</p>
            </div>
          </div>
          <form onSubmit={savePreferences}>
            {prefsError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{prefsError}</span></div> : null}
            <div className="field">
              <label className="label" htmlFor="pref-provider">Provedor padrão</label>
              <select id="pref-provider" className="select" value={defaultProvider} onChange={(e) => setDefaultProvider(e.target.value as DefaultProvider)}>
                {DEFAULT_PROVIDERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <p className="hint">{DEFAULT_PROVIDERS.find((item) => item.id === defaultProvider)?.hint}</p>
            </div>
            <div className="field">
              <label className="label" htmlFor="pref-strategy">Estratégia de roteamento (em Automático)</label>
              <select id="pref-strategy" className="select" value={routingStrategy} onChange={(e) => setRoutingStrategy(e.target.value as RoutingStrategy)}>
                {ROUTING_STRATEGIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <p className="hint">{ROUTING_STRATEGIES.find((item) => item.id === routingStrategy)?.hint}</p>
            </div>
            <label className="checkbox-row mb-2">
              <input type="checkbox" checked={memoryEnabled} onChange={(e) => setMemoryEnabled(e.target.checked)} />
              <span>Usar memória contextual nas conversas</span>
            </label>
            <p className="mb-4 text-[12px] leading-relaxed text-[var(--muted)]">
              Quando ativa, perguntas podem recuperar trechos da sua memória de longo prazo e o contexto recente é salvo na memória de curto prazo. Desativar impede novas gravações automáticas e consultas contextuais; os registros existentes continuam visíveis e gerenciáveis em <strong>Memória</strong>.
            </p>
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <span className="text-[11.5px] text-[var(--faint)]">No roteamento adaptativo, tarefas determinísticas são priorizadas pelo motor local; a seleção manual e o Local First seguem suas escolhas.</span>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingPrefs}>{savingPrefs ? <Spinner size={14} /> : <Check size={14} />} Salvar preferências</button>
            </div>
          </form>
        </section>

        {/* Segurança */}
        <section className="card card-pad">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-strong)]"><ShieldCheck size={18} /></span>
            <div>
              <h2 className="section-title !mb-0">Segurança</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">Sua senha é protegida com PBKDF2-SHA256 e nunca é armazenada em texto puro. Sessões usam cookie HttpOnly e token com hash no banco.</p>
            </div>
          </div>

          <form onSubmit={changePassword} className="mb-5">
            <div className="mb-2 flex items-center gap-2 text-[12.5px] font-bold text-[var(--text)]"><Lock size={14} /> Alterar senha</div>
            {passwordError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{passwordError}</span></div> : null}
            {passwordOk ? <div className="notice notice-success mb-3 text-[12.5px]" role="status"><Check size={15} className="mt-0.5 flex-none" /><span>{passwordOk}</span></div> : null}
            <div className="field">
              <label className="label" htmlFor="pw-current">Senha atual</label>
              <input id="pw-current" type="password" className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label className="label" htmlFor="pw-new">Nova senha</label>
                <input id="pw-new" type="password" className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" minLength={8} maxLength={200} required />
              </div>
              <div className="field">
                <label className="label" htmlFor="pw-confirm">Confirmar nova senha</label>
                <input id="pw-confirm" type="password" className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={8} maxLength={200} required />
              </div>
            </div>
            <p className="hint mb-3 !mt-[-6px]">Mínimo de 8 caracteres, com letras e números. Ao alterar, as demais sessões são encerradas e esta é renovada.</p>
            <button type="submit" className="btn btn-primary btn-sm" disabled={changingPassword}>{changingPassword ? <Spinner size={14} /> : <KeyRound size={14} />} Alterar senha</button>
          </form>

          <div className="border-t border-[var(--border)] pt-4">
            <div className="mb-1 flex items-center gap-2 text-[12.5px] font-bold text-[var(--text)]"><KeyRound size={14} /> Código de recuperação</div>
            <p className="mb-3 text-[12px] leading-relaxed text-[var(--muted)]">
              Sem e-mail no modo local, o código de recuperação é a única forma de redefinir a senha se você esquecê-la. Gerar um novo invalida o anterior.
            </p>
            {recoveryCode ? (
              <div className="rounded-xl border border-[color-mix(in_srgb,var(--warning)_32%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--warning)]">Novo código · exibido apenas agora</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="select-all rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[15px] font-bold tracking-wider text-[var(--text)]">{recoveryCode}</code>
                  <CopyButton text={recoveryCode} label="Copiar código" />
                </div>
                <p className="mt-2 text-[12px] leading-relaxed text-[var(--text-soft)]">Guarde-o em local seguro agora. Ele não será exibido novamente. Use-o em “Esqueci minha senha” junto com seu e-mail.</p>
                <button type="button" className="btn btn-secondary btn-sm mt-2.5" onClick={() => setRecoveryCode(null)}>Já guardei, ocultar código</button>
              </div>
            ) : (
              <form onSubmit={generateRecovery}>
                {recoveryError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{recoveryError}</span></div> : null}
                <div className="field">
                  <label className="label" htmlFor="recovery-password">Senha atual para confirmar</label>
                  <input id="recovery-password" type="password" className="input" value={recoveryPassword} onChange={(e) => setRecoveryPassword(e.target.value)} autoComplete="current-password" />
                </div>
                <button type="submit" className="btn btn-secondary btn-sm" disabled={recoveryBusy}>{recoveryBusy ? <Spinner size={14} /> : <RefreshCw size={14} />} Gerar novo código</button>
              </form>
            )}
          </div>
        </section>

        {/* Dados e privacidade */}
        <section className="card card-pad xl:col-span-2">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-strong)]"><Database size={18} /></span>
            <div>
              <h2 className="section-title !mb-0">Privacidade e seus dados</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">Você controla o que fica salvo. Exportação e exclusão valem apenas para a sua conta e são registradas em auditoria sem dados sensíveis.</p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--text)]"><Download size={15} className="text-[var(--accent-strong)]" /> Exportar dados</div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--muted)]">Baixe um arquivo JSON com perfil, configurações, conversas, mensagens, projetos, arquivos, fios, memórias, execuções e chaves de sessão de API (sem senha, sem código de recuperação e sem chaves de provedores).</p>
              <a href="/api/account/export" download className="btn btn-secondary btn-sm mt-3"><Download size={14} /> Exportar JSON</a>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--text)]"><Trash2 size={15} className="text-[var(--warning)]" /> Limpar memórias</div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--muted)]">Apaga todas as memórias das três camadas (curto prazo, longo prazo e operacional). Projetos, fios e conversas não são afetados.</p>
              <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => setClearOpen(true)}><Trash2 size={14} /> Limpar todas as memórias</button>
            </div>
            <div className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_25%,transparent)] bg-[color-mix(in_srgb,var(--danger)_5%,transparent)] p-4">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--danger)]"><TriangleAlert size={15} /> Excluir conta</div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--muted)]">Remove permanentemente a conta e todos os dados associados: perfil, sessões, configurações, conversas, projetos, fios, memórias e chaves de API. Não há como desfazer.</p>
              <button type="button" className="btn btn-danger btn-sm mt-3" onClick={() => { setDeletePassword(""); setDeleteError(null); setDeleteOpen(true); }}><Trash2 size={14} /> Excluir minha conta</button>
            </div>
          </div>
          <div className="notice mt-4 text-[12px]">
            <ShieldCheck size={15} className="mt-0.5 flex-none text-[var(--success)]" />
            <span>Os dados ficam no banco da aplicação (SQLite local ou D1 na hospedagem). Provedores externos, quando ativados por você, recebem apenas o necessário para responder à conversa.</span>
          </div>
        </section>
      </div>

      <Modal open={clearOpen} onClose={() => { if (!clearing) setClearOpen(false); }} title="Limpar todas as memórias" subtitle="Ação irreversível. Projetos, fios, conversas e configurações permanecem.">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-soft)]">Todas as memórias das três camadas serão apagadas permanentemente. Confirma?</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setClearOpen(false)} disabled={clearing}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={() => void clearMemories()} disabled={clearing}>{clearing ? <Spinner size={15} /> : <Trash2 size={15} />} Limpar memórias</button>
        </div>
      </Modal>

      <Modal open={deleteOpen} onClose={() => { if (!deleting) setDeleteOpen(false); }} title="Excluir conta permanentemente" subtitle="Todos os seus dados serão removidos do banco. Esta ação não pode ser desfeita.">
        <form onSubmit={deleteAccount}>
          {deleteError ? <div className="form-error" role="alert"><TriangleAlert size={16} className="mt-0.5 flex-none" /><span>{deleteError}</span></div> : null}
          <div className="notice notice-danger mb-4 text-[12.5px]">
            <TriangleAlert size={16} className="mt-0.5 flex-none" />
            <span>Conta: <strong>{user.email}</strong>. Se quiser guardar seus dados antes, feche esta janela e use “Exportar JSON”.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="delete-password">Digite sua senha para confirmar</label>
            <input id="delete-password" type="password" className="input" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password" required autoFocus />
          </div>
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteOpen(false)} disabled={deleting}>Manter minha conta</button>
            <button type="submit" className="btn btn-danger" disabled={deleting}>{deleting ? <Spinner size={15} /> : <Trash2 size={15} />} Excluir conta definitivamente</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
