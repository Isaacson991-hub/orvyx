import { Logo } from "@/components/logo";
import { Check, ShieldCheck, Workflow } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside" data-theme="obsidian" aria-label="Sobre a ORVYX">
        <Logo href="/" size={38} subtitle="Autonomous Intelligence Platform" />
        <div className="relative max-w-[460px]">
          <div className="eyebrow">Local-first por princípio</div>
          <h2 className="mt-4 text-[clamp(30px,3.4vw,44px)] font-extrabold leading-[1.06] tracking-[-0.045em] text-[#f5f3f8]">
            Inteligência que executa, com prova em cada etapa.
          </h2>
          <p className="mt-5 text-[14.5px] leading-relaxed text-[#b7b2c6]">
            O motor local da ORVYX executa operações reais sem chaves de API. Seus projetos, conversas e memórias ficam isolados na sua conta.
          </p>
          <ul className="mt-8 space-y-3.5 text-[13.5px] text-[#d6d2e2]">
            {[
              "Nove agentes com ferramentas e limites próprios",
              "Fios de Intenção com aprovação humana e retomada",
              "Memória persistente em três camadas",
              "Provedores externos opcionais, nunca obrigatórios",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-[#8b5cf6]/20 text-[#c4b5fd]">
                  <Check size={12} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
            <Workflow size={17} className="text-[#c4b5fd]" />
            <p className="mt-2 text-[12.5px] font-semibold text-[#f5f3f8]">Fios de Intenção</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[#a9a4ba]">Etapas, dependências e aprovação explícita para operações sensíveis.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
            <ShieldCheck size={17} className="text-[#c4b5fd]" />
            <p className="mt-2 text-[12.5px] font-semibold text-[#f5f3f8]">Dados isolados</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[#a9a4ba]">Sessão em cookie HttpOnly, senha com PBKDF2 e chaves criptografadas.</p>
          </div>
        </div>
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  );
}
