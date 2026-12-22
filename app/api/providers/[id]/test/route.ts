import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";
import { PROVIDER_IDS, testProvider } from "@/providers/service";
import { oneOf } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const providerId = oneOf(id, PROVIDER_IDS, "provider");
    await consumeRateLimit(`provider-test:${user.id}`, 30, 300);
    const result = await testProvider(user.id, providerId);
    await logAudit(user.id, "provider.test", "provider", providerId, clientIp(req), { ok: result.ok, latencyMs: result.latencyMs });
    return ok({ result });
  } catch (error) {
    return errorResponse(error);
  }
}
