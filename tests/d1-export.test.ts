import { describe, expect, it } from "vitest";
import { createD1Db, type D1DatabaseLike } from "@/database/d1";
import {
  D1SnapshotError,
  exportD1Snapshot,
  isD1ExportAuthorized,
  isD1ExportTokenConfigured,
} from "@/database/d1-export";
import {
  ALL_TABLES,
  DATA_TABLES,
  exportDatabase,
  validateExport,
  validateReferentialIntegrity,
  type Row,
} from "@/database/transfer";

const TOKEN = "test-d1-export-token-0123456789abcdef";

function fakeD1(tables: Record<string, Row[]>): D1DatabaseLike {
  const selectFor = (sql: string): Row[] => {
    if (/^SELECT name FROM sqlite_master/i.test(sql)) {
      return Object.keys(tables).map((name) => ({ name }));
    }
    const match = /^SELECT \* FROM ([a-z_]+) ORDER BY/i.exec(sql);
    if (!match) return [];
    return tables[match[1]] ?? [];
  };
  const statement = (sql: string) => {
    const api = {
      bind() {
        return api;
      },
      async all<T>() {
        return { results: selectFor(sql) as T[] };
      },
      async run() {
        return { meta: { changes: 0 } };
      },
    };
    return Object.assign(api, { sql });
  };
  return {
    prepare: statement,
    async batch(statements) {
      return statements.map((item) => ({ results: selectFor((item as unknown as { sql: string }).sql) }));
    },
  };
}

function emptyTables(): Record<string, Row[]> {
  const tables: Record<string, Row[]> = {};
  for (const table of ALL_TABLES) tables[table] = [];
  return tables;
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
    const tables = emptyTables();
    tables.users = [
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
    ];
    tables._migrations = [
      { version: 1, name: "initial_schema", applied_at: now },
      { version: 2, name: "universal_intelligence_routing", applied_at: now },
      { version: 3, name: "gemini_default_model_update", applied_at: now },
      { version: 4, name: "provider_health_and_groq_model_update", applied_at: now },
    ];
    const binding = fakeD1(tables);
    const data = await exportDatabase(createD1Db(binding));
    expect(data.sourceEngine).toBe("d1");
    expect(Object.keys(data.tables).sort()).toEqual([...ALL_TABLES].sort());
    expect(data.counts.users).toBe(1);
    expect(data.counts.conversations).toBe(0);
    expect(data.counts._migrations).toBe(4);
    expect((await validateExport(data)).ok).toBe(true);
  });

  it("lê todas as tabelas do schema 4 em um único batch e preserva IDs, datas e relações", async () => {
    const created = "2026-12-20T10:00:00.000Z";
    const expires = "2027-01-19T10:00:00.000Z";
    const tables = emptyTables();
    tables._cf_KV = [{ key: "internal" }];
    tables.users = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        email: "u@example.com",
        name: "User",
        password_hash: "pbkdf2-sha256$100000$x$y",
        role: "user",
        recovery_code_hash: null,
        created_at: created,
        updated_at: created,
      },
    ];
    tables.sessions = [
      {
        id: "sess-1",
        user_id: "11111111-1111-4111-8111-111111111111",
        token_hash: "token-hash",
        expires_at: expires,
        created_at: created,
        ip: "127.0.0.1",
        user_agent: "test",
      },
    ];
    tables.conversations = [
      {
        id: "c1",
        user_id: "11111111-1111-4111-8111-111111111111",
        title: "Conversa",
        provider: "auto",
        created_at: created,
        updated_at: created,
      },
    ];
    tables.messages = [
      {
        id: "m1",
        conversation_id: "c1",
        user_id: "11111111-1111-4111-8111-111111111111",
        role: "user",
        content: "oi",
        metadata: "{}",
        created_at: created,
      },
    ];
    tables._migrations = [
      { version: 1, name: "initial_schema", applied_at: created },
      { version: 2, name: "universal_intelligence_routing", applied_at: created },
      { version: 3, name: "gemini_default_model_update", applied_at: created },
      { version: 4, name: "provider_health_and_groq_model_update", applied_at: created },
    ];

    const data = await exportD1Snapshot(fakeD1(tables));
    expect(data.sourceEngine).toBe("d1");
    expect(Object.keys(data.tables).sort()).toEqual([...ALL_TABLES].sort());
    expect(Object.keys(data.tables)).not.toContain("_cf_KV");
    expect(data.counts.users).toBe(1);
    expect(data.counts.sessions).toBe(1);
    expect(data.counts.messages).toBe(1);
    expect(data.tables.sessions[0]).toMatchObject({
      id: "sess-1",
      user_id: "11111111-1111-4111-8111-111111111111",
      expires_at: expires,
      created_at: created,
    });
    expect(data.tables.messages[0]).toMatchObject({ id: "m1", conversation_id: "c1" });
    expect((await validateExport(data)).ok).toBe(true);
    expect(validateReferentialIntegrity(data.tables)).toEqual([]);
  });

  it("recusa exportação se faltar tabela esperada ou existir tabela desconhecida", async () => {
    const missing = emptyTables();
    delete missing.messages;
    await expect(exportD1Snapshot(fakeD1(missing))).rejects.toMatchObject({
      code: "D1_MISSING_TABLES",
    });
    await expect(exportD1Snapshot(fakeD1(missing))).rejects.toBeInstanceOf(D1SnapshotError);

    const unknown = emptyTables();
    unknown.extra_table = [{ id: "x" }];
    await expect(exportD1Snapshot(fakeD1(unknown))).rejects.toMatchObject({
      code: "D1_UNKNOWN_TABLES",
    });
    expect(DATA_TABLES.length).toBe(17);
  });
});
