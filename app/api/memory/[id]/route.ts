import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { deleteMemory, updateMemory } from "@/memory/memory";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const body = await readJson(req, 40_000);
    const memory = await updateMemory(user.id, id, { content: body.content, importance: body.importance, kind: body.kind, layer: body.layer });
    return ok({ memory });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    await deleteMemory(user.id, id);
    await logAudit(user.id, "memory.delete", "memory", id, clientIp(req), {});
    return ok({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
