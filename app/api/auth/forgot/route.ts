import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { resetPasswordWithRecovery } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireEmail, requirePassword, requireString } from "@/lib/validation";

/**
 * Password recovery without e-mail: the user proves ownership with the
 * one-time recovery code shown at signup (or regenerated in Settings).
 * A fresh recovery code is returned once after a successful reset.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    await consumeRateLimit(`forgot:${clientIp(req)}`, 10, 900);
    const body = await readJson(req);
    const email = requireEmail(body.email);
    const code = requireString(body.code, "code", { min: 8, max: 40 });
    const newPassword = requirePassword(body.newPassword, "nova senha");
    await consumeRateLimit(`forgot:email:${email}`, 6, 900);
    const result = await resetPasswordWithRecovery(email, code, newPassword);
    return ok({ recoveryCode: result.recoveryCode });
  } catch (error) {
    return errorResponse(error);
  }
}
