import { NextResponse } from "next/server";
import { getSchemaStatus } from "@/database";
import { NO_STORE } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const schema = await getSchemaStatus();
    return NextResponse.json(
      {
        ok: true,
        data: {
          app: "orvyx",
          status: "ok",
          version: "1.0.0",
          localEngine: true,
          database: schema.engine,
          schemaVersion: schema.current,
          schemaLatest: schema.latest,
          time: new Date().toISOString(),
        },
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("[orvyx:health]", error);
    return NextResponse.json(
      { ok: false, error: { code: "UNHEALTHY", message: "Banco de dados indisponível." } },
      { status: 503, headers: NO_STORE },
    );
  }
}
