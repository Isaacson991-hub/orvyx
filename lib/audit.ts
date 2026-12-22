import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";

export async function logAudit(
  userId: string | null,
  action: string,
  resource?: string | null,
  resourceId?: string | null,
  ip?: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    const db = await ensureMigrated();
    await db.run(
      "INSERT INTO audit_logs (id, user_id, action, resource, resource_id, ip, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [crypto.randomUUID(), userId, action, resource ?? null, resourceId ?? null, ip ?? null, JSON.stringify(metadata), nowIso()],
    );
  } catch (error) {
    // Auditoria nunca deve derrubar a operação principal, mas fica registrada.
    console.error("[orvyx:audit]", error);
  }
}
