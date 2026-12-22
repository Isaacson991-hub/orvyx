import { beforeAll, describe, expect, it } from "vitest";
import {
  authenticateUser,
  changePassword,
  deleteUserAccount,
  getUserBySessionToken,
  getUserById,
  issueSession,
  regenerateRecoveryCode,
  registerUser,
  resetPasswordWithRecovery,
  revokeToken,
  updateProfile,
} from "@/lib/auth";
import { hashPassword, PBKDF2_ITERATIONS, verifyPassword } from "@/lib/password";
import { ApiError } from "@/lib/validation";
import { exportUserData } from "@/core/export";
import { db, resetDb, TEST_PASSWORD } from "./helpers";

describe("autenticação e conta", () => {
  beforeAll(async () => {
    await resetDb();
  });

  it("armazena senha com hash PBKDF2 e nunca em texto puro", async () => {
    // Limite rígido do runtime de produção da Cloudflare; local não reproduz o erro.
    expect(PBKDF2_ITERATIONS).toBeLessThanOrEqual(100_000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(100_000);
    const email = `hash-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user } = await registerUser({ email, name: "Hash Teste", password: TEST_PASSWORD });
    const row = await (await db()).get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [user.id]);
    expect(row?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(row?.password_hash).not.toContain(TEST_PASSWORD);
    expect(await verifyPassword(TEST_PASSWORD, row!.password_hash)).toBe(true);
    expect(await verifyPassword("OutraSenha123", row!.password_hash)).toBe(false);
    expect(await hashPassword("x")).not.toBe(await hashPassword("x"));
  });

  it("registra, autentica e impede e-mail duplicado", async () => {
    const email = `auth-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user, recoveryCode } = await registerUser({ email, name: "Ana", password: TEST_PASSWORD });
    expect(user.email).toBe(email);
    expect(user.role).toBe("user");
    expect(recoveryCode).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
    expect((await authenticateUser(email, TEST_PASSWORD))?.id).toBe(user.id);
    expect(await authenticateUser(email, "Errada12345")).toBeNull();
    expect(await authenticateUser("naoexiste@example.com", TEST_PASSWORD)).toBeNull();
    await expect(registerUser({ email, name: "Outra", password: TEST_PASSWORD })).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });

  it("cria sessão com token opaco, valida pelo hash e revoga", async () => {
    const email = `sess-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user } = await registerUser({ email, name: "Sessão", password: TEST_PASSWORD });
    const session = await issueSession(user.id);
    expect(session.token.length).toBeGreaterThan(30);
    const stored = await (await db()).get<{ token_hash: string }>("SELECT token_hash FROM sessions WHERE user_id = ?", [user.id]);
    expect(stored?.token_hash).not.toBe(session.token);
    expect(await getUserBySessionToken(session.token)).toMatchObject({ id: user.id, email });
    expect(await getUserBySessionToken("token-invalido")).toBeNull();
    expect(await getUserBySessionToken(undefined)).toBeNull();
    await revokeToken(session.token);
    expect(await getUserBySessionToken(session.token)).toBeNull();
  });

  it("recupera senha com código de uso único e emite novo código", async () => {
    const email = `rec-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user, recoveryCode } = await registerUser({ email, name: "Rec", password: TEST_PASSWORD });
    await expect(resetPasswordWithRecovery(email, "AAAA-BBBB-CCCC-DDDD", "NovaSenha123")).rejects.toMatchObject({ status: 400 });
    const result = await resetPasswordWithRecovery(email, recoveryCode, "NovaSenha123");
    expect(result.userId).toBe(user.id);
    expect(result.recoveryCode).not.toBe(recoveryCode);
    expect(await authenticateUser(email, TEST_PASSWORD)).toBeNull();
    expect((await authenticateUser(email, "NovaSenha123"))?.id).toBe(user.id);
    await expect(resetPasswordWithRecovery(email, recoveryCode, "OutraSenha123")).rejects.toMatchObject({ status: 400 });
    expect((await resetPasswordWithRecovery(email, result.recoveryCode, "OutraSenha123")).userId).toBe(user.id);
  });

  it("troca a senha, invalida sessões antigas e exige senha atual correta", async () => {
    const email = `chg-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user, recoveryCode } = await registerUser({ email, name: "Troca", password: TEST_PASSWORD });
    const oldSession = await issueSession(user.id);
    await expect(changePassword(user.id, "Errada123", "NovaSenha123")).rejects.toMatchObject({ status: 400 });
    await changePassword(user.id, TEST_PASSWORD, "NovaSenha123");
    expect(await getUserBySessionToken(oldSession.token)).toBeNull();
    expect(await authenticateUser(email, "NovaSenha123")).not.toBeNull();

    await expect(regenerateRecoveryCode(user.id, "Errada123")).rejects.toMatchObject({ status: 400 });
    const newCode = await regenerateRecoveryCode(user.id, "NovaSenha123");
    expect(newCode).not.toBe(recoveryCode);
    await expect(resetPasswordWithRecovery(email, recoveryCode, "OutraSenha123")).rejects.toMatchObject({ status: 400 });
    await expect(resetPasswordWithRecovery(email, newCode, "OutraSenha123")).resolves.toMatchObject({ userId: user.id });
  });

  it("atualiza perfil e exclui a conta somente com a senha correta", async () => {
    const email = `del-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user } = await registerUser({ email, name: "Excluir", password: TEST_PASSWORD });
    const updated = await updateProfile(user.id, "Nome Atualizado");
    expect(updated.name).toBe("Nome Atualizado");
    expect((await getUserById(user.id))?.name).toBe("Nome Atualizado");

    const session = await issueSession(user.id);
    await expect(deleteUserAccount(user.id, "Errada123")).rejects.toMatchObject({ status: 400 });
    expect(await getUserById(user.id)).not.toBeNull();
    await deleteUserAccount(user.id, TEST_PASSWORD);
    expect(await getUserById(user.id)).toBeNull();
    expect(await getUserBySessionToken(session.token)).toBeNull();
    expect(await authenticateUser(email, TEST_PASSWORD)).toBeNull();
  });

  it("exporta dados do usuário sem hashes, código de recuperação ou chaves de provedor", async () => {
    const email = `exp-${crypto.randomUUID().slice(0, 6)}@example.com`;
    const { user } = await registerUser({ email, name: "Export", password: TEST_PASSWORD });
    const exported = await exportUserData(user.id);
    const text = JSON.stringify(exported);
    expect(text).toContain(email);
    expect(text).not.toContain("password_hash");
    expect(text).not.toContain("recovery_code_hash");
    expect(text).not.toContain("api_key_encrypted");
    expect(text).not.toContain(TEST_PASSWORD);
    const error = new ApiError(404, "NOT_FOUND", "x");
    expect(error.status).toBe(404);
  });
});
