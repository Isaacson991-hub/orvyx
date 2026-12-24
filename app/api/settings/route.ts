import { NextRequest } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, ok, readJson } from "@/lib/api";
import { requireUser, updateProfile } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getUserSettings, updateUserSettings } from "@/lib/settings";
import { requireString } from "@/lib/validation";

export async function GET() {
  try {
    const user = await requireUser();
    const settings = await getUserSettings(user.id);
    return ok({ user, settings });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const body = await readJson(req, 50_000);
    let updatedUser = user;
    if (body.name !== undefined) {
      updatedUser = await updateProfile(user.id, requireString(body.name, "name", { min: 2, max: 80 }));
    }
    const settingsPatch: Record<string, unknown> = {};
    for (const key of ["theme", "accent", "reducedMotion", "defaultProvider", "routingStrategy", "memoryEnabled", "bio"]) {
      if (body[key] !== undefined) settingsPatch[key] = body[key];
    }
    const settings = Object.keys(settingsPatch).length ? await updateUserSettings(user.id, settingsPatch) : await getUserSettings(user.id);
    await logAudit(user.id, "settings.update", "user_settings", user.id, clientIp(req), { keys: Object.keys(body) });
    return ok({ user: updatedUser, settings });
  } catch (error) {
    return errorResponse(error);
  }
}
