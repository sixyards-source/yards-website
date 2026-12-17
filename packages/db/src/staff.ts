/** Staff accounts (identity comes from Cloudflare Access; role and TOTP live here). */
import { randomId, randomToken, sha256Hex, type Role } from "@sy/shared";
import { addMinutes, nowIso, type Db } from "./db.ts";
import { audit } from "./audit.ts";

export interface Staff { id: string; email: string; role: Role; active: boolean; totpSecret: string | null }

const SQL_BY_EMAIL = "SELECT id, email, role, active, totp_secret AS totpSecret FROM staff WHERE email = ?";

export async function staffByEmail(db: Db, email: string): Promise<Staff | null> {
  const r = await db.prepare(SQL_BY_EMAIL).bind(email.toLowerCase()).first<Omit<Staff, "active"> & { active: number }>();
  return r ? { ...r, active: r.active === 1 } : null;
}

export async function listStaff(db: Db) {
  return (await db.prepare("SELECT id, email, role, active, totp_secret IS NOT NULL AS hasTotp, created_at AS createdAt FROM staff ORDER BY created_at")
    .all<{ id: string; email: string; role: Role; active: number; hasTotp: number; createdAt: string }>()).results;
}

export async function upsertStaff(db: Db, actor: string, email: string, role: Role, active: boolean): Promise<void> {
  await db.prepare(`INSERT INTO staff (id, email, role, active) VALUES (?1, lower(?2), ?3, ?4)
    ON CONFLICT(email) DO UPDATE SET role = ?3, active = ?4`).bind(randomId(), email, role, active ? 1 : 0).run();
  if (!active) await db.prepare("DELETE FROM staff_sessions WHERE staff_id = (SELECT id FROM staff WHERE email = lower(?))").bind(email).run();
  await audit(db, { actor, action: "team.upsert", target: email.toLowerCase(), details: { role, active } });
}

/** At least one active owner must remain. */
export async function activeOwners(db: Db): Promise<number> {
  return (await db.prepare("SELECT count(*) AS n FROM staff WHERE role = 'owner' AND active = 1").first<{ n: number }>())?.n ?? 0;
}

export async function setTotp(db: Db, staffId: string, secret: string | null): Promise<void> {
  await db.prepare("UPDATE staff SET totp_secret = ? WHERE id = ?").bind(secret, staffId).run();
  await audit(db, { actor: staffId, action: secret ? "totp.enrol" : "totp.reset", target: staffId });
}

// Staff sessions only track step-up; identity is re-checked with Access on every request.
export async function staffSession(db: Db, staffId: string, token: string | undefined): Promise<{ token: string; steppedUpUntil: string | null; fresh: boolean }> {
  if (token && token.length <= 100) {
    const r = await db.prepare("SELECT stepped_up_until AS s FROM staff_sessions WHERE token_hash = ? AND staff_id = ? AND expires_at > ?")
      .bind(await sha256Hex(token), staffId, nowIso()).first<{ s: string | null }>();
    if (r) return { token, steppedUpUntil: r.s, fresh: false };
  }
  const t = randomToken();
  await db.batch([
    db.prepare("DELETE FROM staff_sessions WHERE expires_at < ?").bind(nowIso()),
    db.prepare("INSERT INTO staff_sessions (token_hash, staff_id, expires_at) VALUES (?, ?, ?)").bind(await sha256Hex(t), staffId, addMinutes(new Date(), 12 * 60).toISOString()),
  ]);
  return { token: t, steppedUpUntil: null, fresh: true };
}

/** Sign out: drops this admin session (and with it any step-up). Access is signed out separately by the browser redirect. */
export async function endStaffSession(db: Db, staffId: string, token: string): Promise<void> {
  await db.prepare("DELETE FROM staff_sessions WHERE token_hash = ? AND staff_id = ?").bind(await sha256Hex(token), staffId).run();
  await audit(db, { actor: staffId, action: "staff.signout", target: staffId });
}

const STEP_UP_MINUTES = 15;
export async function markSteppedUp(db: Db, staffId: string, token: string): Promise<void> {
  await db.prepare("UPDATE staff_sessions SET stepped_up_until = ? WHERE token_hash = ? AND staff_id = ?")
    .bind(addMinutes(new Date(), STEP_UP_MINUTES).toISOString(), await sha256Hex(token), staffId).run();
  await audit(db, { actor: staffId, action: "stepup.ok", target: staffId });
}

export async function dashboardCounts(db: Db) {
  return db.prepare(`SELECT
    (SELECT count(*) FROM orders WHERE status = 'pending_payment') AS pendingPayment,
    (SELECT count(*) FROM orders WHERE status = 'pending_payment' AND customer_says_paid_at IS NOT NULL) AS saidPaid,
    (SELECT count(*) FROM orders WHERE status IN ('paid','packed')) AS toShip,
    (SELECT count(*) FROM orders WHERE status = 'return_requested') AS returns,
    (SELECT count(*) FROM enquiries WHERE status = 'new') AS enquiries,
    (SELECT count(*) FROM reviews WHERE status = 'pending') AS reviews,
    (SELECT count(*) FROM reservations WHERE status = 'active' AND kind = 'dm') AS dmHolds,
    (SELECT count(*) FROM sarees WHERE status = 'available') AS available,
    (SELECT count(*) FROM sarees WHERE status = 'draft') AS drafts`).first<Record<string, number>>();
}
