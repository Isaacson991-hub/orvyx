import { resetDatabaseForTests, ensureMigrated } from "@/database";
import { registerUser } from "@/lib/auth";

export const TEST_PASSWORD = "SenhaOrvyx123";

export async function resetDb(): Promise<void> {
  await resetDatabaseForTests();
  await ensureMigrated();
}

export async function makeUser(prefix = "user"): Promise<{ id: string; email: string; name: string; recoveryCode: string }> {
  const email = `${prefix}-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const { user, recoveryCode } = await registerUser({ email, name: `Usuário ${prefix}`, password: TEST_PASSWORD });
  return { id: user.id, email: user.email, name: user.name, recoveryCode };
}

export async function db(): Promise<Awaited<ReturnType<typeof ensureMigrated>>> {
  return ensureMigrated();
}
