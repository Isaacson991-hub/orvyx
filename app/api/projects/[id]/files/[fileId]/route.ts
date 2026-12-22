import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteProjectFile, getProjectFile } from "@/projects/projects";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; fileId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser();
    const { id, fileId } = await params;
    const file = await getProjectFile(user.id, id, fileId);
    return ok({ file });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id, fileId } = await params;
    await deleteProjectFile(user.id, id, fileId, clientIp(req));
    return ok({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
