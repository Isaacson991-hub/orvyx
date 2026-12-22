import Link from "next/link";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/logo";

export const metadata = { title: "Sem conexão" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center px-5 py-12 text-center">
      <Logo size={46} subtitle="Autonomous Intelligence Platform" />
      <div className="card card-pad mt-8 w-full max-w-md">
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
          <WifiOff size={22} />
        </span>
        <h1 className="text-[22px] font-bold tracking-[-0.03em]">Você está sem conexão</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">
          O shell do ORVYX está instalado, mas esta página precisa do servidor. Reconecte e tente novamente. Nenhum dado privado é guardado em cache pelo service worker.
        </p>
        <Link href="/dashboard" className="btn btn-primary mt-6 w-full">
          Tentar novamente
        </Link>
      </div>
    </main>
  );
}
