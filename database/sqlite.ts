import { Db, normalizeParams, RunResult } from "./types";

type SqliteModule = {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      all(...params: unknown[]): Record<string, unknown>[];
      get(...params: unknown[]): Record<string, unknown> | undefined;
      run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    };
    close(): void;
  };
};

function builtin<T>(name: string): T {
  const proc = process as unknown as { getBuiltinModule?: (id: string) => unknown };
  if (typeof proc.getBuiltinModule !== "function") {
    throw new Error("node:sqlite indisponível neste runtime. Use Node.js 22.5+ ou publique com D1.");
  }
  const mod = proc.getBuiltinModule(name) as T | undefined;
  if (!mod) throw new Error(`Módulo interno ${name} indisponível.`);
  return mod;
}

export function createSqliteDb(filePath: string): Db {
  const { DatabaseSync } = builtin<SqliteModule>("node:sqlite");
  if (filePath !== ":memory:") {
    const fs = builtin<{ mkdirSync(path: string, opts: { recursive: boolean }): void }>("node:fs");
    const path = builtin<{ dirname(p: string): string }>("node:path");
    const dir = path.dirname(filePath);
    if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (filePath !== ":memory:") {
    try {
      db.exec("PRAGMA journal_mode = WAL;");
      db.exec("PRAGMA busy_timeout = 5000;");
    } catch {
      // A rede de segurança fica por conta do SQLite; não impede o uso local.
    }
  }

  return {
    kind: "sqlite",
    async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      return db.prepare(sql).all(...normalizeParams(params)) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      return db.prepare(sql).get(...normalizeParams(params)) as T | undefined;
    },
    async run(sql: string, params: unknown[] = []): Promise<RunResult> {
      const result = db.prepare(sql).run(...normalizeParams(params));
      return {
        changes: Number(result.changes ?? 0),
        lastRowId: Number(result.lastInsertRowid ?? 0),
      };
    },
    async execStatements(statements: string[]): Promise<void> {
      for (const statement of statements) db.exec(statement);
    },
    close(): void {
      db.close();
    },
  };
}
