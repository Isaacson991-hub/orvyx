import { NextRequest } from "next/server";
import { getAgentDefinition } from "@/agents/definitions";
import { runAgent } from "@/agents/runtime";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { badRequest, notFound, optionalString, requireString } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await params;
    const agent = getAgentDefinition(id);
    if (!agent) throw notFound("Agente não encontrado.");
    await consumeRateLimit(`agent-run:${user.id}`, 60, 300);
    const body = await readJson(req, 240_000);
    const task = requireString(body.task, "task", { min: 2, max: 8000 });
    const toolId = optionalString(body.toolId, "toolId", { max: 80 }) || undefined;
    if (toolId) {
      if (!agent.tools.includes(toolId)) throw badRequest(`O agente ${agent.name} não pode usar a ferramenta "${toolId}".`);
    }
    let input: Record<string, unknown> = {};
    if (body.input !== undefined) {
      if (!body.input || typeof body.input !== "object" || Array.isArray(body.input)) throw badRequest("O campo input deve ser um objeto JSON.");
      input = body.input as Record<string, unknown>;
    }
    const result = await runAgent({
      userId: user.id,
      agentId: agent.id,
      task,
      toolInvocation: toolId ? { toolId, input } : undefined,
      source: "api",
      ip: clientIp(req),
    });
    return ok({ run: result });
  } catch (error) {
    return errorResponse(error);
  }
}
