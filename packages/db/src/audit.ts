/** Append-only, hash-chained audit log. Details carry ids only, never customer PII. */
import type { Db } from "./db.ts";

const GENESIS = "0".repeat(64);

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface AuditEntry {
  actor: string;
  action: string;
  target?: string;
  details?: Record<string, string | number | boolean | null>;
}

const payload = (at: string, e: Required<AuditEntry>, prev: string): string =>
  [prev, at, e.actor, e.action, e.target, JSON.stringify(e.details)].join("|");

const SQL_LAST = "SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1";
const SQL_INSERT = "INSERT INTO audit_log (at, actor, action, target, details, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)";

/** Appends one entry. prev_hash is UNIQUE, so a concurrent fork fails and we retry on the new head. */
export async function audit(db: Db, entry: AuditEntry): Promise<void> {
  const e = { target: "", details: {}, ...entry };
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await db.prepare(SQL_LAST).first<{ hash: string }>();
    const prev = last?.hash ?? GENESIS;
    const at = new Date().toISOString();
    const hash = await sha256Hex(payload(at, e, prev));
    try {
      await db.prepare(SQL_INSERT).bind(at, e.actor, e.action, e.target, JSON.stringify(e.details), prev, hash).run();
      return;
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("UNIQUE"))) throw err;
    }
  }
  throw new Error("audit_contention");
}

/** Re-computes the chain. Returns the id of the first broken row, or null if intact. */
export async function verifyAudit(db: Db): Promise<number | null> {
  const rows = await db.prepare("SELECT id, at, actor, action, target, details, prev_hash, hash FROM audit_log ORDER BY id")
    .all<{ id: number; at: string; actor: string; action: string; target: string; details: string; prev_hash: string; hash: string }>();
  let prev = GENESIS;
  for (const r of rows.results) {
    const expected = await sha256Hex([prev, r.at, r.actor, r.action, r.target, r.details].join("|"));
    if (r.prev_hash !== prev || r.hash !== expected) return r.id;
    prev = r.hash;
  }
  return null;
}

export async function recentAudit(db: Db, limit = 100) {
  const r = await db.prepare("SELECT id, at, actor, action, target, details FROM audit_log ORDER BY id DESC LIMIT ?")
    .bind(limit).all<{ id: number; at: string; actor: string; action: string; target: string; details: string }>();
  return r.results;
}
