import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listProviderStatuses } from "@/providers/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const data = await listProviderStatuses(user.id);
    return ok(data);
  } catch (error) {
    return errorResponse(error);
  }
}
