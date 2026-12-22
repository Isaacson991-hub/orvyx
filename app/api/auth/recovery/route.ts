import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { regenerateRecoveryCode, requireUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireString } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await consumeRateLimit(`recovery:${user.id}`, 6, 900);
    const body = await readJson(req);
    const password = requireString(body.password, "password", { min: 1, max: 200 });
    const recoveryCode = await regenerateRecoveryCode(user.id, password);
    return ok({ recoveryCode });
  } catch (error) {
    return errorResponse(error);
  }
}
