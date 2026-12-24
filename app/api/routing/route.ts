import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getRoutingAnalytics } from "@/intelligence/routing-analytics";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const data = await getRoutingAnalytics(user.id);
    return ok(data);
  } catch (error) {
    return errorResponse(error);
  }
}
