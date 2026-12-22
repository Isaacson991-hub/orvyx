import { NextRequest } from "next/server";
import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getThread, recoverInterruptedThreads } from "@/threads/threads";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser();
    const { id } = await params;
    await getThread(user.id, id); // ownership check before recovery
    await recoverInterruptedThreads(user.id, 15_000);
    const thread = await getThread(user.id, id);
    return ok({ thread });
  } catch (error) {
    return errorResponse(error);
  }
}
