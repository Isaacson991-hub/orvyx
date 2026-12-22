import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { approveThreadStep, runThread } from "@/threads/threads";
import { optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const body = await readJson(req, 10_000);
    const stepId = optionalString(body.stepId, "stepId", { max: 80 }) || undefined;
    await approveThreadStep(user.id, id, stepId, clientIp(req));
    const thread = await runThread(user.id, id, { recoverStaleMs: 0, ip: clientIp(req) });
    return ok({ thread });
  } catch (error) {
    return errorResponse(error);
  }
}
