import { Db, normalizeParams, RunResult } from "./types";

/**
 * Structural types for the Cloudflare D1 binding. Kept local so the project
 * does not depend on a specific workers-types version. Used only by the
 * temporary transition export route and explicit ORVYX_DB=d1 mode.
 */
interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
  batch(statements: D1PreparedStatementLike[]): Promise<unknown[]>;
}

export function createD1Db(binding: D1DatabaseLike): Db {
  return {
    kind: "d1",
    async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await binding.prepare(sql).bind(...normalizeParams(params)).all<T>();
      return result.results ?? [];
    },
    async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const rows = await this.all<T>(sql, params);
      return rows[0];
    },
    async run(sql: string, params: unknown[] = []): Promise<RunResult> {
      const result = await binding.prepare(sql).bind(...normalizeParams(params)).run();
      return {
        changes: Number(result.meta?.changes ?? 0),
        lastRowId: result.meta?.last_row_id,
      };
    },
    async execStatements(statements: string[]): Promise<void> {
      if (!statements.length) return;
      // D1 batch is atomic: either every statement applies or none does.
      const prepared = statements.map((sql) => binding.prepare(sql));
      await binding.batch(prepared);
    },
  };
}
