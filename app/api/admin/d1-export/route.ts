import { NextRequest, NextResponse } from "next/server";
import { createD1Db } from "@/database/d1";
import {
  isD1ExportAuthorized,
  isD1ExportTokenConfigured,
  resolveD1ExportBinding,
} from "@/database/d1-export";
import { exportDatabase } from "@/database/transfer";

/**
 * TEMPORARY admin route for exporting the legacy D1 data during the authorized
 * transition. It is hidden (404) unless ORVYX_D1_EXPORT_TOKEN is set to a
 * strong secret (>= 24 chars) and requires `Authorization: Bearer <token>`.
 * Remove this route, the token and the D1 binding after the data migration.
 */
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ ok: false, error: { code, message } }, { status, headers: HEADERS });
}

export async function POST(req: NextRequest) {
  const token = process.env.ORVYX_D1_EXPORT_TOKEN;
  if (!isD1ExportTokenConfigured(token)) return jsonError(404, "NOT_FOUND", "Rota não encontrada.");
  if (!(await isD1ExportAuthorized(req.headers.get("authorization"), token))) {
    return jsonError(401, "UNAUTHORIZED", "Token de exportação inválido.");
  }
  try {
    const binding = await resolveD1ExportBinding();
    if (!binding) return jsonError(503, "D1_UNAVAILABLE", "Binding D1 indisponível neste runtime.");
    const data = await exportDatabase(createD1Db(binding));
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return new NextResponse(JSON.stringify(data), {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="orvyx-d1-export-${stamp}.json"`,
      },
    });
  } catch {
    // Never log export data, token or SQL details.
    console.error("[orvyx:admin:d1-export] export failed");
    return jsonError(500, "EXPORT_FAILED", "Falha ao exportar os dados do D1.");
  }
}
