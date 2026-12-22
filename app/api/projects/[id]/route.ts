import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import {
  deleteProject,
  getProject,
  getProjectActivity,
  listProjectFiles,
  setProjectArchived,
  updateProject,
} from "@/projects/projects";
import { listThreads } from "@/threads/threads";
import { booleanValue } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const [project, files, activity, allThreads] = await Promise.all([
      getProject(user.id, id),
      listProjectFiles(user.id, id),
      getProjectActivity(user.id, id),
      listThreads(user.id, { limit: 200 }),
    ]);
    const threads = allThreads.filter((thread) => thread.projectId === id);
    return ok({
      project,
      files: files.map((file) => ({ id: file.id, name: file.name, kind: file.kind, sizeBytes: file.sizeBytes, createdAt: file.createdAt, updatedAt: file.updatedAt, preview: file.content.slice(0, 240) })),
      threads,
      activity,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const ip = clientIp(req);
    const body = await readJson(req, 20_000);
    let project = await getProject(user.id, id);
    if (body.name !== undefined || body.description !== undefined) {
      project = await updateProject(user.id, id, { name: body.name, description: body.description }, ip);
    }
    if (body.archived !== undefined) {
      project = await setProjectArchived(user.id, id, booleanValue(body.archived, "archived"), { ip, source: "ui" });
    }
    return ok({ project });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    await deleteProject(user.id, id, clientIp(req));
    return ok({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
