import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson, userAgent } from "@/lib/api";
import { logAudit } from "@/lib/audit";
import { authenticateUser, issueSession, setSessionCookie } from "@/lib/auth";
import { clearRateLimit, consumeRateLimit } from "@/lib/rate-limit";
import { ApiError, requireEmail, requireString } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = clientIp(req);
    const body = await readJson(req);
    const email = requireEmail(body.email);
    const password = requireString(body.password, "password", { min: 1, max: 200 });
    const key = `login:${ip}:${email}`;
    await consumeRateLimit(key, 8, 900);
    const user = await authenticateUser(email, password);
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "E-mail ou senha inválidos.");
    await clearRateLimit(key);
    const session = await issueSession(user.id, { ip, userAgent: userAgent(req) });
    await setSessionCookie(session.token, session.expiresAt);
    await logAudit(user.id, "auth.login", "session", null, ip, {});
    return ok({ user });
  } catch (error) {
    return errorResponse(error);
  }
}
