import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteConversation, getConversation, getConversationMessages, renameConversation } from "@/core/chat";
import { badRequest, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const [conversation, messages] = await Promise.all([getConversation(user.id, id), getConversationMessages(user.id, id)]);
    return ok({ conversation, messages });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const body = await readJson(req, 10_000);
    const title = optionalString(body.title, "title", { max: 100 });
    if (!title) throw badRequest("Informe um título para a conversa.");
    const conversation = await renameConversation(user.id, id, title);
    return ok({ conversation });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    await deleteConversation(user.id, id, clientIp(req));
    return ok({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
