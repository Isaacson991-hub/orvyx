import { NextResponse } from "next/server";
import { exportUserData } from "@/core/export";
import { errorResponse, NO_STORE } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function GET() {
  try {
    const user = await requireUser();
    const data = await exportUserData(user.id);
    await logAudit(user.id, "account.export", "user", user.id, null, {});
    return NextResponse.json(
      { ok: true, data },
      {
        headers: {
          ...NO_STORE,
          "Content-Disposition": `attachment; filename="orvyx-export-${new Date().toISOString().slice(0, 10)}.json"`,
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
