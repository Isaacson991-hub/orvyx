import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";
import { badRequest, notFound } from "@/lib/validation";
import { executeTool, getTool } from "@/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const tool = getTool(id);
    if (!tool) throw notFound("Ferramenta não encontrada.");
    await consumeRateLimit(`tool-run:${user.id}`, 60, 300);
    const body = await readJson(req, 340_000);
    const input = body.input === undefined ? {} : body.input;
    if (!input || typeof input !== "object" || Array.isArray(input)) throw badRequest("O campo input deve ser um objeto JSON.");
    const ip = clientIp(req);
    const outcome = await executeTool(id, input, { userId: user.id, source: "api", ip });
    await logAudit(user.id, "tool.run", "tool", tool.id, ip, { executionId: outcome.executionId });
    return ok({ outcome });
  } catch (error) {
    return errorResponse(error);
  }
}
