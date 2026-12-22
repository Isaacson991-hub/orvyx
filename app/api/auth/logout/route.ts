import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok } from "@/lib/api";
import { logAudit } from "@/lib/audit";
import { SESSION_COOKIE, clearSessionCookie, getUserBySessionToken, revokeToken } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) {
      const user = await getUserBySessionToken(token);
      await revokeToken(token);
      if (user) await logAudit(user.id, "auth.logout", "session", null, clientIp(req), {});
    }
    await clearSessionCookie();
    return ok({ loggedOut: true });
  } catch (error) {
    return errorResponse(error);
  }
}
