"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, RefreshCw, TriangleAlert, X, type LucideIcon } from "lucide-react";

export type Tone = "violet" | "green" | "amber" | "red" | "blue" | "pink" | "gray";

export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return <span className={`spinner ${className}`} style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Badge({ children, tone = "gray", className = "" }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <TriangleAlert size={16} className="mt-0.5 flex-none" />
      <span className="min-w-0 flex-1 break-words">{message}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="inline-flex flex-none items-center gap-1 font-semibold underline decoration-current/40 underline-offset-2">
          <RefreshCw size={13} /> Tentar de novo
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon size={20} />
      </span>
      <div className="text-[14.5px] font-semibold text-[var(--text)]">{title}</div>
      <p className="max-w-[420px]">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  // O portal só existe no navegador; todos os modais começam fechados, então não há divergência de hidratação.
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal-panel ${wide ? "modal-panel-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div className="min-w-0">
            <h2 className="text-[18px] font-bold tracking-[-0.02em] text-[var(--text)]">{title}</h2>
            {subtitle ? <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon btn-sm" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function CopyButton({ text, label = "Copiar", className = "" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFailed(false);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFailed(true);
      window.setTimeout(() => setFailed(false), 2200);
    }
  }

  return (
    <button type="button" onClick={copy} className={`btn btn-secondary btn-sm ${className}`} aria-live="polite">
      {copied ? <Check size={14} className="text-[var(--success)]" /> : <Copy size={14} />}
      {failed ? "Não foi possível copiar" : copied ? "Copiado" : label}
    </button>
  );
}

export function LoadingBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card card-pad space-y-3" aria-label="Carregando">
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="skeleton h-4" style={{ width: `${[92, 70, 54, 82, 62][index % 5]}%` }} />
      ))}
    </div>
  );
}
