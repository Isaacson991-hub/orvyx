import { getDashboard } from "@/core/dashboard";
import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const data = await getDashboard(user.id);
    return ok({ ...data, user: { name: user.name, email: user.email } });
  } catch (error) {
    return errorResponse(error);
  }
}
