/**
 * The subset of the D1 API this project uses. Cloudflare's `D1Database` satisfies it,
 * and tests use a node:sqlite adapter with the same shape (test/sqlite-d1.ts).
 * Rule: SQL text is always a constant; values only ever go through bind().
 */
export interface Stmt {
  bind(...values: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}

export interface Db {
  prepare(sql: string): Stmt;
  /** Runs all statements in one transaction: all succeed or none do. */
  batch(statements: Stmt[]): Promise<unknown[]>;
}

export const nowIso = (d: Date = new Date()): string => d.toISOString();
export const addMinutes = (d: Date, m: number): Date => new Date(d.getTime() + m * 60_000);

/** D1/SQLite constraint errors surface as messages; match on our RAISE() codes. */
export function isDbError(err: unknown, code: string): boolean {
  return err instanceof Error && err.message.includes(code);
}
