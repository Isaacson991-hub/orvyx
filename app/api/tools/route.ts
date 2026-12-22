import { errorResponse, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listTools, publicTool, TOOL_CATEGORY_LABELS } from "@/tools";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser();
    return ok({ tools: listTools().map(publicTool), categories: TOOL_CATEGORY_LABELS });
  } catch (error) {
    return errorResponse(error);
  }
}
