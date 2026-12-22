import { NextRequest } from "next/server";
import { assertSameOrigin, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createConversation, listConversations } from "@/core/chat";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const conversations = await listConversations(user.id);
    return ok({ conversations });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const body = await readJson(req, 10_000);
    const conversation = await createConversation(user.id, body.title);
    return ok({ conversation }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
