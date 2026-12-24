"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bot,
  BrainCircuit,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plug,
  Settings,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface NavItem {
  href: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/agents", label: "Agentes", icon: Bot },
  { href: "/projects", label: "Projetos", icon: FolderKanban },
  { href: "/threads", label: "Fios de Intenção", shortLabel: "Fios", icon: Workflow },
  { href: "/memory", label: "Memória", icon: BrainCircuit },
  { href: "/providers", label: "Provedores", icon: Plug },
  { href: "/settings", label: "Configurações", icon: Settings },
];

const BOTTOM = NAV.filter((item) => ["/dashboard", "/chat", "/threads", "/projects", "/memory"].includes(item.href));

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "O"
  );
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Navegação do workspace">
      {NAV.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link key={item.href} href={item.href} className="nav-item" data-active={active} aria-current={active ? "page" : undefined} onClick={onNavigate}>
            <Icon size={17} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function UserBlock({ user, onLogout, loggingOut, error }: { user: { name: string; email: string; role: string }; onLogout: () => void; loggingOut: boolean; error: string | null }) {
  return (
    <div className="mt-auto border-t border-[var(--border)] pt-3">
      <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl border border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-[var(--accent-soft)] text-[12px] font-bold text-[var(--accent-strong)]">
          {initials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-[var(--text)]">
            {user.name}
            {user.role === "admin" ? <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-strong)]">admin</span> : null}
          </div>
          <div className="truncate text-[11.5px] text-[var(--muted)]">{user.email}</div>
        </div>
        <button type="button" onClick={onLogout} disabled={loggingOut} className="btn btn-ghost btn-icon btn-sm" aria-label="Sair da conta" title="Sair">
          {loggingOut ? <Spinner size={15} /> : <LogOut size={16} />}
        </button>
      </div>
      {error ? <p className="mt-1.5 px-1 text-[11.5px] text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}

export function AppShell({ user, children }: { user: { name: string; email: string; role: string }; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await api("/api/auth/logout", { method: "POST", redirectOn401: false });
      router.push("/login");
      router.refresh();
    } catch (error) {
      setLogoutError(errorMessage(error));
      setLoggingOut(false);
    }
  }

  return (
    <div className="app-frame">
      <aside className="sidebar" aria-label="Barra lateral">
        <div className="px-2">
          <Logo href="/dashboard" size={34} subtitle="Intelligence Platform" />
        </div>
        <div className="mt-7 px-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--faint)]">Workspace</div>
        <div className="mt-2 flex-1 overflow-y-auto">
          <NavLinks pathname={pathname} />
        </div>
        <div className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 px-3 py-2.5">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--text-soft)]">
            <span className="live-dot" /> Motor local ativo
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">Sem chave de API obrigatória. Nove agentes disponíveis.</p>
        </div>
        <UserBlock user={user} onLogout={logout} loggingOut={loggingOut} error={logoutError} />
      </aside>

      {drawerOpen ? (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Menu de navegação">
            <div className="flex items-center justify-between px-2">
              <Logo size={32} subtitle="Intelligence Platform" />
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setDrawerOpen(false)} aria-label="Fechar menu">
                <X size={18} />
              </button>
            </div>
            <div className="mt-7 px-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--faint)]">Workspace</div>
            <div className="mt-2 flex-1 overflow-y-auto">
              <NavLinks pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
            </div>
            <UserBlock user={user} onLogout={logout} loggingOut={loggingOut} error={logoutError} />
          </aside>
        </>
      ) : null}

      <div className="app-main">
        <header className="topbar">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setDrawerOpen(true)} aria-label="Abrir menu">
            <Menu size={20} />
          </button>
          <Logo href="/dashboard" size={27} />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-soft)]">
            <span className="live-dot" /> Local
          </span>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
        <nav className="bottom-nav" aria-label="Navegação rápida">
          {BOTTOM.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="bottom-nav-item" data-active={active} aria-current={active ? "page" : undefined}>
                <Icon size={19} />
                {item.shortLabel ?? item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
