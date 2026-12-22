import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createProject, listProjects } from "@/projects/projects";
import { oneOf } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const status = oneOf(req.nextUrl.searchParams.get("status"), ["active", "archived", "all"] as const, "status", "all");
    const projects = await listProjects(user.id, status);
    return ok({ projects });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const body = await readJson(req, 20_000);
    const project = await createProject(user.id, { name: body.name, description: body.description }, { source: "ui", ip: clientIp(req) });
    return ok({ project }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
