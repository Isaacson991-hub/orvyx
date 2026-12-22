import Link from "next/link";
import { ForgotForm } from "@/components/auth-forms";
import { Logo } from "@/components/logo";

export const metadata = { title: "Redefinir senha" };

export default function ForgotPage() {
  return (
    <>
      <div className="auth-topbar">
        <Logo href="/" size={30} />
        <Link href="/login" className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--text)]">
          Entrar
        </Link>
      </div>
      <ForgotForm />
    </>
  );
}
