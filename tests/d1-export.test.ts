import { describe, expect, it } from "vitest";
import { createD1Db, type D1DatabaseLike } from "@/database/d1";
import { isD1ExportAuthorized, isD1ExportTokenConfigured } from "@/database/d1-export";
import { ALL_TABLES, exportDatabase, validateExport } from "@/database/transfer";

const TOKEN = "test-d1-export-token-0123456789abcdef";

function fakeD1(tables: Record<string, Record<string, unknown>[]>): D1DatabaseLike {
  const statement = (sql: string) => {
    let params: unknown[] = [];
    const api = {
      bind(...values: unknown[]) {
        params = values;
        return api;
      },
      async all<T>() {
        const match = /^SELECT \* FROM ([a-z_]+) ORDER BY/i.exec(sql);
        if (!match) return { results: [] as T[] };
        void params;
        return { results: (tables[match[1]] ?? []) as T[] };
      },
      async run() {
        return { meta: { changes: 0 } };
      },
    };
    return api;
  };
  return {
    prepare: statement,
    async batch(statements) {
      return statements;
    },
  };
}

describe("exportação temporária do D1", () => {
  it("só aceita token forte, configurado e igual no cabeçalho Bearer", async () => {
    expect(isD1ExportTokenConfigured(undefined)).toBe(false);
    expect(isD1ExportTokenConfigured("curto")).toBe(false);
    expect(isD1ExportTokenConfigured(TOKEN)).toBe(true);
    expect(await isD1ExportAuthorized(null, TOKEN)).toBe(false);
    expect(await isD1ExportAuthorized("Bearer outro-token-0123456789abcdef", TOKEN)).toBe(false);
    expect(await isD1ExportAuthorized(`Bearer ${TOKEN}`, undefined)).toBe(false);
    expect(await isD1ExportAuthorized(`Basic ${TOKEN}`, TOKEN)).toBe(false);
    expect(await isD1ExportAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(await isD1ExportAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(true);
  });

  it("gera exportação verificável por meio do adaptador D1 isolado", async () => {
    const now = "2026-12-29T00:00:00.000Z";
    const binding = fakeD1({
      users: [
        {
          id: "u1",
          email: "u1@example.com",
          name: "User 1",
          password_hash: "hash",
          role: "user",
          recovery_code_hash: null,
          created_at: now,
          updated_at: now,
        },
      ],
      _migrations: [
        { version: 1, name: "initial_schema", applied_at: now },
        { version: 2, name: "universal_intelligence_routing", applied_at: now },
        { version: 3, name: "gemini_default_model_update", applied_at: now },
        { version: 4, name: "provider_health_and_groq_model_update", applied_at: now },
      ],
    });
    const data = await exportDatabase(createD1Db(binding));
    expect(data.sourceEngine).toBe("d1");
    expect(Object.keys(data.tables).sort()).toEqual([...ALL_TABLES].sort());
    expect(data.counts.users).toBe(1);
    expect(data.counts.conversations).toBe(0);
    expect(data.counts._migrations).toBe(4);
    expect((await validateExport(data)).ok).toBe(true);
  });
});
