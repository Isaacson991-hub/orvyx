import { NextRequest, NextResponse } from "next/server";
import {
  D1SnapshotError,
  exportD1Snapshot,
  isD1ExportAuthorized,
  isD1ExportTokenConfigured,
  resolveD1ExportBinding,
} from "@/database/d1-export";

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
    const data = await exportD1Snapshot(binding);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return new NextResponse(JSON.stringify(data), {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="orvyx-d1-export-${stamp}.json"`,
      },
    });
  } catch (error) {
    // Never log export data, token or SQL details.
    const code = error instanceof D1SnapshotError ? error.code : "EXPORT_FAILED";
    console.error("[orvyx:admin:d1-export]", code);
    return jsonError(500, code, "Falha ao exportar os dados do D1.");
  }
}
