import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson, userAgent } from "@/lib/api";
import { changePassword, issueSession, requireUser, setSessionCookie } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { requirePassword, requireString } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const ip = clientIp(req);
    await consumeRateLimit(`password:${user.id}`, 8, 900);
    const body = await readJson(req);
    const currentPassword = requireString(body.currentPassword, "currentPassword", { min: 1, max: 200 });
    const newPassword = requirePassword(body.newPassword, "nova senha");
    await changePassword(user.id, currentPassword, newPassword);
    const session = await issueSession(user.id, { ip, userAgent: userAgent(req) });
    await setSessionCookie(session.token, session.expiresAt);
    await logAudit(user.id, "auth.session_rotated", "session", null, ip, { reason: "password_change" });
    return ok({ changed: true });
  } catch (error) {
    return errorResponse(error);
  }
}
