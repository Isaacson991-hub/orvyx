import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";

export const metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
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
        <Link href="/register" className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--text)]">
          Criar conta
        </Link>
      </div>
      <LoginForm />
    </>
  );
}
