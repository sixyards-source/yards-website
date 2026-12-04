/** Test-only D1 look-alike over node:sqlite. Never bundled into a Worker. */
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Db, Stmt } from "../src/db.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "migrations");

class SqliteStmt implements Stmt {
  constructor(private readonly db: DatabaseSync, readonly sql: string, readonly values: SQLInputValue[] = []) {}
  bind(...values: unknown[]): Stmt {
    return new SqliteStmt(this.db, this.sql, values.map((v) => (v === undefined ? null : (v as SQLInputValue))));
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.values) as T[] };
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  runSync() {
    return this.db.prepare(this.sql).run(...this.values);
  }
}

export function createTestDb(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;");
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    raw.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  }
  return {
    raw,
    prepare: (sql: string) => new SqliteStmt(raw, sql),
    async batch(statements: Stmt[]) {
      raw.exec("BEGIN");
      try {
        const out = statements.map((s) => (s as SqliteStmt).runSync());
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
