import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createThread, listThreads, recoverInterruptedThreads, THREAD_STATUSES, type ThreadStatus } from "@/threads/threads";
import { optionalString, requireString } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    await recoverInterruptedThreads(user.id, 15_000);
    const rawStatus = req.nextUrl.searchParams.get("status");
    const status = rawStatus && (THREAD_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as ThreadStatus) : "all";
    const threads = await listThreads(user.id, { status, limit: 100 });
    return ok({ threads });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await consumeRateLimit(`threads:${user.id}`, 30, 300);
    const body = await readJson(req, 340_000);
    const objective = requireString(body.objective, "objective", { min: 3, max: 2500 });
    const title = optionalString(body.title, "title", { max: 100 }) || undefined;
    const projectId = optionalString(body.projectId, "projectId", { max: 80 }) || null;
    const csv = optionalString(body.csv, "csv", { max: 300_000 }) || undefined;
    const code = optionalString(body.code, "code", { max: 200_000 }) || undefined;
    const text = optionalString(body.text, "text", { max: 120_000 }) || undefined;
    const thread = await createThread(user.id, { objective, title, projectId, csv, code, text, source: "ui", ip: clientIp(req) });
    return ok({ thread }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
