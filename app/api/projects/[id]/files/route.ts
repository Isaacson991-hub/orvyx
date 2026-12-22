import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { addProjectFile } from "@/projects/projects";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const body = await readJson(req, 340_000);
    const file = await addProjectFile(user.id, id, { name: body.name, content: body.content, kind: body.kind }, clientIp(req));
    return ok({ file: { id: file.id, name: file.name, kind: file.kind, sizeBytes: file.sizeBytes, createdAt: file.createdAt, updatedAt: file.updatedAt } }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
