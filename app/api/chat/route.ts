import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { sendMessage } from "@/core/chat";
import { consumeRateLimit } from "@/lib/rate-limit";
import { optionalString, oneOf, requireString } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await consumeRateLimit(`chat:${user.id}`, 180, 300);
    const body = await readJson(req, 260_000);
    const message = requireString(body.message, "message", { min: 1, max: 40_000 });
    const provider = oneOf(body.provider, ["auto", "local_first", "local", "gemini", "groq", "openrouter"] as const, "provider", "auto");
    const conversationId = optionalString(body.conversationId, "conversationId", { max: 80 }) || null;
    const result = await sendMessage(user.id, { conversationId, message, provider, signal: req.signal, ip: clientIp(req) });
    return ok(result);
  } catch (error) {
    return errorResponse(error);
  }
}
