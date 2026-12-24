"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { CopyButton, Spinner } from "@/components/ui";

function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete: string;
  hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={show ? "text" : "password"}
          className="input pr-12"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          onClick={() => setShow((current) => !current)}
          className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          aria-label={show ? "Ocultar senha" : "Mostrar senha"}
          tabIndex={-1}
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <TriangleAlert size={16} className="mt-0.5 flex-none" />
      <span>{message}</span>
    </div>
  );
}

function RecoveryReveal({ code, title, text, cta, href }: { code: string; title: string; text: string; cta: string; href: string }) {
  return (
    <div className="animate-in">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
        <ShieldCheck size={22} />
      </span>
      <h1 className="text-[26px] font-extrabold tracking-[-0.035em]">{title}</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">{text}</p>
      <div className="mt-5">
        <div className="label">Código de recuperação</div>
        <code className="recovery-code">{code}</code>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <CopyButton text={code} label="Copiar código" />
          <span className="text-[12px] text-[var(--muted)]">Guarde em local seguro. Ele não será exibido novamente.</span>
        </div>
      </div>
      <a href={href} className="btn btn-primary btn-lg mt-6 w-full">
        {cta}
        <ArrowRight size={18} />
      </a>
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", body: { email, password }, redirectOn401: false });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <div className="auth-card">
      <div className="eyebrow">Acessar</div>
      <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.035em]">Bem-vindo de volta</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">Entre para continuar seus projetos, conversas e Fios de Intenção.</p>
      <form onSubmit={onSubmit} method="post" className="mt-7" noValidate>
        <FormError message={error} />
        <div className="field">
          <label className="label" htmlFor="login-email">
            E-mail
          </label>
          <input id="login-email" name="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" inputMode="email" required autoFocus />
        </div>
        <PasswordField id="login-password" label="Senha" value={password} onChange={setPassword} placeholder="Sua senha" autoComplete="current-password" />
        <div className="mb-5 flex justify-end">
          <Link href="/forgot" className="text-[12.5px] font-semibold text-[var(--accent-strong)] hover:underline">
            Esqueci minha senha
          </Link>
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>
          {loading ? <Spinner /> : null}
          {loading ? "Entrando..." : "Entrar"}
          {!loading ? <ArrowRight size={18} /> : null}
        </button>
      </form>
      <p className="mt-6 text-center text-[13px] text-[var(--muted)]">
        Ainda não tem conta?{" "}
        <Link href="/register" className="font-semibold text-[var(--accent-strong)] hover:underline">
          Criar conta
        </Link>
      </p>
    </div>
  );
}

export function RegisterForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    if (password !== confirm) {
      setError("As senhas não coincidem.");
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("A senha precisa ter pelo menos 8 caracteres e combinar letras e números.");
      return;
    }
    setLoading(true);
    try {
      const data = await api<{ user: { name: string }; recoveryCode: string }>("/api/auth/register", {
        method: "POST",
        body: { name, email, password },
        redirectOn401: false,
      });
      setRecoveryCode(data.recoveryCode);
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  if (recoveryCode) {
    return (
      <RecoveryReveal
        code={recoveryCode}
        title="Conta criada"
        text="Sua conta na ORVYX está pronta. Como não há serviço de e-mail configurado, a recuperação de senha usa este código de uso único."
        cta="Entrar na ORVYX"
        href="/dashboard"
      />
    );
  }

  return (
    <div className="auth-card">
      <div className="eyebrow">Começar agora</div>
      <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.035em]">Crie sua conta</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">Funciona sem chaves de API. Você pode ativar provedores externos depois, se quiser.</p>
      <form onSubmit={onSubmit} method="post" className="mt-7" noValidate>
        <FormError message={error} />
        <div className="field">
          <label className="label" htmlFor="register-name">
            Nome
          </label>
          <input id="register-name" name="name" type="text" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Como devemos chamar você" autoComplete="name" minLength={2} maxLength={80} required autoFocus />
        </div>
        <div className="field">
          <label className="label" htmlFor="register-email">
            E-mail
          </label>
          <input id="register-email" name="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" inputMode="email" required />
        </div>
        <PasswordField id="register-password" label="Senha" value={password} onChange={setPassword} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" hint="Use pelo menos 8 caracteres, combinando letras e números." />
        <PasswordField id="register-confirm" label="Confirmar senha" value={confirm} onChange={setConfirm} placeholder="Repita a senha" autoComplete="new-password" />
        <button type="submit" className="btn btn-primary btn-lg mt-2 w-full" disabled={loading}>
          {loading ? <Spinner /> : null}
          {loading ? "Criando conta..." : "Criar conta"}
          {!loading ? <ArrowRight size={18} /> : null}
        </button>
        <p className="hint mt-4 text-center">Ao criar a conta, você recebe um código de recuperação de uso único. Guarde-o com segurança.</p>
      </form>
      <p className="mt-6 text-center text-[13px] text-[var(--muted)]">
        Já tem conta?{" "}
        <Link href="/login" className="font-semibold text-[var(--accent-strong)] hover:underline">
          Entrar
        </Link>
      </p>
    </div>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    if (newPassword !== confirm) {
      setError("As senhas não coincidem.");
      return;
    }
    setLoading(true);
    try {
      const data = await api<{ recoveryCode: string }>("/api/auth/forgot", {
        method: "POST",
        body: { email, code, newPassword },
        redirectOn401: false,
      });
      setNewRecoveryCode(data.recoveryCode);
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  if (newRecoveryCode) {
    return (
      <RecoveryReveal
        code={newRecoveryCode}
        title="Senha redefinida"
        text="Sua senha foi alterada e todas as sessões antigas foram encerradas. Este é o seu novo código de recuperação de uso único."
        cta="Entrar com a nova senha"
        href="/login"
      />
    );
  }

  return (
    <div className="auth-card">
      <div className="eyebrow">Recuperação de acesso</div>
      <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.035em]">Redefinir senha</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">
        A ORVYX não envia e-mails. Use o código de recuperação que você recebeu ao criar a conta. Cada código funciona uma vez e será substituído por um novo.
      </p>
      <form onSubmit={onSubmit} method="post" className="mt-7" noValidate>
        <FormError message={error} />
        <div className="field">
          <label className="label" htmlFor="forgot-email">
            E-mail da conta
          </label>
          <input id="forgot-email" name="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" inputMode="email" required autoFocus />
        </div>
        <div className="field">
          <label className="label" htmlFor="forgot-code">
            Código de recuperação
          </label>
          <div className="relative">
            <KeyRound size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input id="forgot-code" name="code" type="text" className="input pl-10 font-mono uppercase tracking-[0.08em]" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required />
          </div>
        </div>
        <PasswordField id="forgot-password" label="Nova senha" value={newPassword} onChange={setNewPassword} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" hint="Use pelo menos 8 caracteres, combinando letras e números." />
        <PasswordField id="forgot-confirm" label="Confirmar nova senha" value={confirm} onChange={setConfirm} placeholder="Repita a nova senha" autoComplete="new-password" />
        <button type="submit" className="btn btn-primary btn-lg mt-2 w-full" disabled={loading}>
          {loading ? <Spinner /> : null}
          {loading ? "Redefinindo..." : "Redefinir senha"}
        </button>
      </form>
      <p className="mt-6 text-center text-[13px] text-[var(--muted)]">
        Lembrou a senha?{" "}
        <Link href="/login" className="font-semibold text-[var(--accent-strong)] hover:underline">
          Voltar para o login
        </Link>
      </p>
    </div>
  );
}
