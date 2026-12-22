import { ensureMigrated } from "@/database";
import { addDaysIso, nowIso } from "@/database/types";
import { ApiError } from "./validation";

interface RateRow {
  key: string;
  count: number;
  reset_at: string;
}

/**
 * Fixed-window limiter persisted in the database so it also works across
 * serverless instances. Throws 429 when the limit is reached.
 */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const db = await ensureMigrated();
  const now = nowIso();
  const row = await db.get<RateRow>("SELECT key, count, reset_at FROM rate_limits WHERE key = ?", [key]);
  if (!row || row.reset_at <= now) {
    const resetAt = new Date(Date.now() + windowSeconds * 1000).toISOString();
    await db.run(
      "INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at",
      [key, resetAt],
    );
    return;
  }
  if (Number(row.count) >= limit) {
    const retryAfter = Math.max(1, Math.ceil((new Date(row.reset_at).getTime() - Date.now()) / 1000));
    throw new ApiError(429, "RATE_LIMITED", `Muitas tentativas. Tente novamente em ${retryAfter} segundo(s).`, {
      retryAfter,
    });
  }
  await db.run("UPDATE rate_limits SET count = count + 1 WHERE key = ?", [key]);
}

export async function clearRateLimit(key: string): Promise<void> {
  const db = await ensureMigrated();
  await db.run("DELETE FROM rate_limits WHERE key = ?", [key]);
}

export async function purgeExpiredRateLimits(): Promise<void> {
  const db = await ensureMigrated();
  const cutoff = addDaysIso(-1);
  await db.run("DELETE FROM rate_limits WHERE reset_at < ?", [cutoff]);
}
