export type DbParam = string | number | null;

export interface RunResult {
  changes: number;
  lastRowId?: number;
}

/**
 * Minimal database contract. Two adapters implement it: node:sqlite (local /
 * tests) and Cloudflare D1 (published site). Domain code never talks to a
 * driver directly.
 */
export interface Db {
  readonly kind: "sqlite" | "d1";
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<RunResult>;
  execStatements(statements: string[]): Promise<void>;
  close?(): void;
}

export function normalizeParams(params: unknown[] = []): DbParam[] {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string") return value;
    if (value instanceof Date) return value.toISOString();
    return JSON.stringify(value);
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}
