import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";
import { PROVIDER_IDS, updateProvider } from "@/providers/service";
import { oneOf } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const providerId = oneOf(id, PROVIDER_IDS, "provider");
    await consumeRateLimit(`providers:${user.id}`, 40, 300);
    const body = await readJson(req, 20_000);
    const patch: Record<string, unknown> = {};
    for (const key of ["enabled", "apiKey", "model", "baseUrl", "clearKey", "isDefault"]) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
    const provider = await updateProvider(user.id, providerId, patch);
    // Nunca registrar a chave; apenas quais campos foram alterados.
    await logAudit(user.id, "provider.update", "provider", providerId, clientIp(req), {
      fields: Object.keys(patch),
      keyChanged: typeof patch.apiKey === "string" || patch.clearKey === true,
      enabled: provider.enabled,
    });
    return ok({ provider });
  } catch (error) {
    return errorResponse(error);
  }
}
