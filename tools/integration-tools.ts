import { ensureMigrated } from "@/database";
import { registerTool } from "./registry";

registerTool({
  id: "integration.provider_status",
  name: "Estado dos provedores",
  category: "integrations",
  description: "Consulta o estado dos provedores de IA configurados pelo próprio usuário, sem expor chaves.",
  inputSchema: [],
  risk: "low",
  allowedAgents: ["executor"],
  async execute(_input, ctx) {
    const db = await ensureMigrated();
    const rows = await db.all<{ provider: string; enabled: number; model: string; last_status: string | null; last_tested_at: string | null }>(
      "SELECT provider, enabled, model, last_status, last_tested_at FROM providers WHERE user_id = ? ORDER BY provider",
      [ctx.userId],
    );
    const enabled = rows.filter((row) => Boolean(row.enabled)).map((row) => row.provider);
    return {
      summary: `Motor local sempre disponível; provedores externos ativos: ${enabled.length ? enabled.join(", ") : "nenhum"}.`,
      data: {
        local: { available: true, requiresKey: false },
        providers: rows.map((row) => ({
          provider: row.provider,
          enabled: Boolean(row.enabled),
          model: row.model,
          lastStatus: row.last_status,
          lastTestedAt: row.last_tested_at,
        })),
      },
    };
  },
});
