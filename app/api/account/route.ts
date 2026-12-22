import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { clearSessionCookie, deleteUserAccount, requireUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireString } from "@/lib/validation";

export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await consumeRateLimit(`account-delete:${user.id}`, 5, 900);
    const body = await readJson(req);
    const password = requireString(body.password, "password", { min: 1, max: 200 });
    await deleteUserAccount(user.id, password);
    await clearSessionCookie();
    void clientIp(req);
    return ok({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
