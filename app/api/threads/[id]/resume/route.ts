import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { resumeThread } from "@/threads/threads";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const thread = await resumeThread(user.id, id, clientIp(req));
    return ok({ thread });
  } catch (error) {
    return errorResponse(error);
  }
}
