import { NextRequest } from "next/server";
import { clientIp, assertSameOrigin, errorResponse, ok, readJson, userAgent } from "@/lib/api";
import { logAudit } from "@/lib/audit";
import { issueSession, registerUser, setSessionCookie } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireEmail, requirePassword, requireString } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = clientIp(req);
    await consumeRateLimit(`register:${ip}`, 10, 3600);
    const body = await readJson(req);
    const name = requireString(body.name, "name", { min: 2, max: 80 });
    const email = requireEmail(body.email);
    const password = requirePassword(body.password);
    const { user, recoveryCode } = await registerUser({ email, name, password, ip });
    const session = await issueSession(user.id, { ip, userAgent: userAgent(req) });
    await setSessionCookie(session.token, session.expiresAt);
    await logAudit(user.id, "auth.login", "session", null, ip, { via: "register" });
    return ok({ user, recoveryCode }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
