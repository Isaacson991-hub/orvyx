import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { clearMemories, listMemories, MEMORY_LAYERS, memoryStats, saveMemory, type MemoryLayer } from "@/memory/memory";
import { badRequest, oneOf } from "@/lib/validation";

export const dynamic = "force-dynamic";

function parseLayer(value: string | null): MemoryLayer | "all" {
  return oneOf(value ?? "all", ["all", ...MEMORY_LAYERS] as const, "layer", "all");
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const layer = parseLayer(req.nextUrl.searchParams.get("layer"));
    const [memories, stats] = await Promise.all([listMemories(user.id, { layer }), memoryStats(user.id)]);
    return ok({ memories, stats, layer });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const body = await readJson(req, 40_000);
    if (typeof body.content !== "string" || body.content.length > 20_000) throw badRequest("Conteúdo inválido.");
    const { memory, deduplicated } = await saveMemory(user.id, {
      content: body.content,
      layer: body.layer,
      kind: body.kind,
      importance: body.importance,
      source: "manual",
    });
    await logAudit(user.id, "memory.save", "memory", memory.id, clientIp(req), { layer: memory.layer });
    return ok({ memory, deduplicated }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const rawLayer = req.nextUrl.searchParams.get("layer");
    const layer = rawLayer ? parseLayer(rawLayer) : undefined;
    const removed = await clearMemories(user.id, layer && layer !== "all" ? layer : undefined);
    await logAudit(user.id, "memory.clear", "memory", null, clientIp(req), { layer: layer ?? "all", removed });
    return ok({ removed });
  } catch (error) {
    return errorResponse(error);
  }
}
