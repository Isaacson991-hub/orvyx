import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth-forms";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";

export const metadata = { title: "Criar conta" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }
  if (user) redirect("/dashboard");
  return (
    <>
      <div className="auth-topbar">
        <Logo href="/" size={30} />
        <Link href="/login" className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--text)]">
          Entrar
        </Link>
      </div>
      <RegisterForm />
    </>
  );
}
