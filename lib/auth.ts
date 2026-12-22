import { cookies, headers } from "next/headers";
import { ensureMigrated } from "@/database";
import { addDaysIso, nowIso } from "@/database/types";
import { logAudit } from "./audit";
import {
  generateRecoveryCode,
  hashPassword,
  hashRecoveryCode,
  randomToken,
  sha256Hex,
  verifyPassword,
  verifyRecoveryCode,
} from "./password";
import { badRequest, conflict, unauthorized } from "./validation";

export const SESSION_COOKIE = "orvyx_session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  createdAt: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  password_hash?: string;
  recovery_code_hash?: string | null;
  created_at: string;
}

function mapUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "admin" ? "admin" : "user",
    createdAt: row.created_at,
  };
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
  ip?: string;
}): Promise<{ user: SessionUser; recoveryCode: string }> {
  const db = await ensureMigrated();
  const existing = await db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", [input.email]);
  if (existing) throw conflict("Já existe uma conta com este e-mail.");
  const id = crypto.randomUUID();
  const now = nowIso();
  const recoveryCode = generateRecoveryCode();
  const bootstrapEmail = process.env.ORVYX_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const role = bootstrapEmail && bootstrapEmail === input.email ? "admin" : "user";
  await db.run(
    "INSERT INTO users (id, email, name, password_hash, role, recovery_code_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, input.email, input.name, await hashPassword(input.password), role, await hashRecoveryCode(recoveryCode), now, now],
  );
  await db.run("INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)", [id, now]);
  await logAudit(id, "auth.register", "user", id, input.ip ?? null, { role });
  return {
    user: { id, email: input.email, name: input.name, role, createdAt: now },
    recoveryCode,
  };
}

export async function authenticateUser(email: string, password: string): Promise<SessionUser | null> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = ?", [email]);
  if (!row || !row.password_hash) return null;
  const valid = await verifyPassword(password, row.password_hash);
  return valid ? mapUser(row) : null;
}

export async function getUserById(userId: string): Promise<SessionUser | null> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, created_at FROM users WHERE id = ?", [userId]);
  return row ? mapUser(row) : null;
}

export async function issueSession(
  userId: string,
  meta: { ip?: string; userAgent?: string } = {},
): Promise<{ token: string; expiresAt: string }> {
  const db = await ensureMigrated();
  const token = randomToken(32);
  const now = nowIso();
  const expiresAt = addDaysIso(SESSION_DAYS);
  await db.run(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [crypto.randomUUID(), userId, await sha256Hex(token), expiresAt, now, meta.ip ?? null, (meta.userAgent ?? "").slice(0, 300) || null],
  );
  // Limpeza oportunista de sessões expiradas.
  await db.run("DELETE FROM sessions WHERE expires_at <= ?", [now]);
  return { token, expiresAt };
}

async function isSecureRequest(): Promise<boolean> {
  if (process.env.ORVYX_APP_ORIGIN?.startsWith("https://")) return true;
  try {
    const h = await headers();
    return (h.get("x-forwarded-proto") || "").split(",")[0].trim() === "https";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await isSecureRequest(),
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: await isSecureRequest(),
    path: "/",
    expires: new Date(0),
  });
}

export async function getUserBySessionToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const db = await ensureMigrated();
  const tokenHash = await sha256Hex(token);
  const now = nowIso();
  const row = await db.get<UserRow>(
    `SELECT u.id, u.email, u.name, u.role, u.created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    [tokenHash, now],
  );
  if (!row) {
    await db.run("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  return mapUser(row);
}

/** For Server Components and route handlers running in a request scope. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return getUserBySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function revokeToken(token: string | undefined | null): Promise<void> {
  if (!token) return;
  const db = await ensureMigrated();
  await db.run("DELETE FROM sessions WHERE token_hash = ?", [await sha256Hex(token)]);
}

/** For API routes: returns the user or throws 401. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}

export async function resetPasswordWithRecovery(
  email: string,
  code: string,
  newPassword: string,
): Promise<{ userId: string; recoveryCode: string }> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, recovery_code_hash, created_at FROM users WHERE email = ?", [email]);
  const valid = row ? await verifyRecoveryCode(code, row.recovery_code_hash ?? null) : false;
  if (!row || !valid) throw badRequest("E-mail ou código de recuperação inválido.");
  const newCode = generateRecoveryCode();
  await db.run("UPDATE users SET password_hash = ?, recovery_code_hash = ?, updated_at = ? WHERE id = ?", [
    await hashPassword(newPassword),
    await hashRecoveryCode(newCode),
    nowIso(),
    row.id,
  ]);
  await db.run("DELETE FROM sessions WHERE user_id = ?", [row.id]);
  await logAudit(row.id, "auth.password_reset", "user", row.id);
  return { userId: row.id, recoveryCode: newCode };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, password_hash, created_at FROM users WHERE id = ?", [userId]);
  if (!row?.password_hash || !(await verifyPassword(currentPassword, row.password_hash))) {
    throw badRequest("Senha atual incorreta.");
  }
  if (await verifyPassword(newPassword, row.password_hash)) {
    throw badRequest("A nova senha precisa ser diferente da senha atual.");
  }
  await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
    await hashPassword(newPassword),
    nowIso(),
    userId,
  ]);
  await db.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
  await logAudit(userId, "auth.password_change", "user", userId);
}

export async function regenerateRecoveryCode(userId: string, currentPassword: string): Promise<string> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, password_hash, created_at FROM users WHERE id = ?", [userId]);
  if (!row?.password_hash || !(await verifyPassword(currentPassword, row.password_hash))) {
    throw badRequest("Senha atual incorreta.");
  }
  const code = generateRecoveryCode();
  await db.run("UPDATE users SET recovery_code_hash = ?, updated_at = ? WHERE id = ?", [
    await hashRecoveryCode(code),
    nowIso(),
    userId,
  ]);
  await logAudit(userId, "auth.recovery_regenerated", "user", userId);
  return code;
}

export async function updateProfile(userId: string, name: string): Promise<SessionUser> {
  const db = await ensureMigrated();
  await db.run("UPDATE users SET name = ?, updated_at = ? WHERE id = ?", [name, nowIso(), userId]);
  const user = await getUserById(userId);
  if (!user) throw new Error("Usuário não encontrado após atualização.");
  return user;
}

export async function deleteUserAccount(userId: string, password: string): Promise<void> {
  const db = await ensureMigrated();
  const row = await db.get<UserRow>("SELECT id, email, name, role, password_hash, created_at FROM users WHERE id = ?", [userId]);
  if (!row?.password_hash || !(await verifyPassword(password, row.password_hash))) {
    throw badRequest("Senha incorreta.");
  }
  await db.run("DELETE FROM users WHERE id = ?", [userId]);
  await logAudit(null, "account.delete", "user", userId);
}
