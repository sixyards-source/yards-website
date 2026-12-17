/** Admin inventory. Cost data is read/written only through the *Private functions, which routes gate on inventory.cost.*. */
import { assertTransition, SAREE_TRANSITIONS, floorPrice, lowestSafeDiscount, randomId, cents, captionHints, sareeInput,
  type SareeInput, type SareePrivateInput, type SareeStatus, type Cents } from "@sy/shared";
import { wrote, type Db } from "./db.ts";
import { audit } from "./audit.ts";

export interface AdminSaree {
  id: string; sku: string; slug: string; title: string; story: string; type: string; fabric: string;
  weave: string; origin: string; bodyColour: string; borderColour: string; design: string; occasion: string;
  zari: string; blouse: string; lengthCm: number; weightG: number | null; priceCents: number;
  status: SareeStatus; location: "SG" | "IN"; publishedAt: string | null; updatedAt: string; version: number;
  photoCount: number; source: "manual" | "instagram"; needsReview: number; importNote: string; cover: string | null;
}

const ADMIN_COLUMNS = `s.id, s.sku, s.slug, s.title, s.story, s.type, s.fabric, s.weave, s.origin, s.body_colour AS bodyColour,
  s.border_colour AS borderColour, s.design, s.occasion, s.zari, s.blouse, s.length_cm AS lengthCm, s.weight_g AS weightG,
  s.price_cents AS priceCents, s.status, s.location, s.published_at AS publishedAt, s.updated_at AS updatedAt, s.version,
  s.source, s.needs_review AS needsReview, s.import_note AS importNote,
  (SELECT count(*) FROM photos p WHERE p.saree_id = s.id) AS photoCount,
  (SELECT p.key FROM photos p WHERE p.saree_id = s.id ORDER BY p.sort, p.created_at LIMIT 1) AS cover`;
const SQL_LIST = `SELECT ${ADMIN_COLUMNS} FROM sarees s
  WHERE (?1 = '' OR s.status = ?1)
    AND (?2 = '' OR instr(lower(s.sku || ' ' || s.title), lower(?2)) > 0)
    AND (?5 = '' OR s.source = ?5)
    AND (?6 = 0 OR s.needs_review = 1)
  ORDER BY s.updated_at DESC LIMIT ?3 OFFSET ?4`;
const SQL_GET = `SELECT ${ADMIN_COLUMNS} FROM sarees s WHERE s.id = ?`;
const SQL_INSERT = `INSERT INTO sarees (id, sku, slug, title, story, type, fabric, weave, origin, body_colour, border_colour,
  design, occasion, zari, blouse, length_cm, weight_g, price_cents, location)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)`;
const SQL_UPDATE = `UPDATE sarees SET sku = ?2, slug = ?3, title = ?4, story = ?5, type = ?6, fabric = ?7, weave = ?8, origin = ?9,
  body_colour = ?10, border_colour = ?11, design = ?12, occasion = ?13, zari = ?14, blouse = ?15, length_cm = ?16,
  weight_g = ?17, price_cents = ?18, location = ?19, needs_review = 0, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id = ?1 AND version = ?20 RETURNING 1`;
const SQL_STATUS = `UPDATE sarees SET status = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  published_at = CASE WHEN ?2 IN ('available','coming_soon') THEN coalesce(published_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE published_at END,
  version = version + 1 WHERE id = ?1 AND status = ?3 RETURNING 1`;

const slugify = (title: string, sku: string): string =>
  `${title}-${sku}`.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

const values = (id: string, s: SareeInput) => [
  id, s.sku, s.slug ?? slugify(s.title, s.sku), s.title, s.story, s.type, s.fabric, s.weave, s.origin, s.bodyColour,
  s.borderColour, s.design, s.occasion, s.zari, s.blouse, s.lengthCm, s.weightG, s.priceCents, s.location,
];

export async function listAdmin(db: Db, opts: { status?: string; q?: string; source?: "" | "manual" | "instagram"; review?: boolean; limit?: number; offset?: number } = {}) {
  const r = await db.prepare(SQL_LIST).bind(opts.status ?? "", opts.q ?? "", opts.limit ?? 50, opts.offset ?? 0, opts.source ?? "", opts.review ? 1 : 0).all<AdminSaree>();
  return r.results;
}

export async function getAdmin(db: Db, id: string): Promise<AdminSaree | null> {
  return db.prepare(SQL_GET).bind(id).first<AdminSaree>();
}

export async function createSaree(db: Db, actor: string, input: SareeInput): Promise<string> {
  const id = randomId();
  await db.prepare(SQL_INSERT).bind(...values(id, input)).run();
  await audit(db, { actor, action: "saree.create", target: id, details: { sku: input.sku } });
  return id;
}

/** Optimistic concurrency: fails with "stale" if someone else saved first. */
export async function updateSaree(db: Db, actor: string, id: string, version: number, input: SareeInput): Promise<void> {
  if (!(await wrote(db.prepare(SQL_UPDATE).bind(...values(id, input), version)))) throw new Error("stale");
  await audit(db, { actor, action: "saree.update", target: id, details: { sku: input.sku, priceCents: input.priceCents } });
}

export async function setSareeStatus(db: Db, actor: string, id: string, to: SareeStatus, reason = ""): Promise<void> {
  const cur = await db.prepare("SELECT status FROM sarees WHERE id = ?").bind(id).first<{ status: SareeStatus }>();
  if (!cur) throw new Error("not_found");
  if (to === "reserved" || cur.status === "reserved") throw new Error("use_reservations"); // holds go through reservations
  assertTransition("saree", SAREE_TRANSITIONS, cur.status, to);
  if (!(await wrote(db.prepare(SQL_STATUS).bind(id, to, cur.status)))) throw new Error("stale");
  await audit(db, { actor, action: "saree.status", target: id, details: { from: cur.status, to, reason } });
}

// ───────── Owner-only cost data ─────────
export interface PrivateView { costCents: number; supplier: string; notes: string; floorCents: Cents; safeDiscountCents: Cents }

export async function getPrivate(db: Db, id: string): Promise<PrivateView | null> {
  const r = await db.prepare(`SELECT p.cost_cents AS costCents, p.supplier, p.notes, s.price_cents AS priceCents
    FROM saree_private p JOIN sarees s ON s.id = p.saree_id WHERE p.saree_id = ?`)
    .bind(id).first<{ costCents: number; supplier: string; notes: string; priceCents: number }>();
  if (!r) return null;
  const cost = cents(r.costCents);
  return { costCents: r.costCents, supplier: r.supplier, notes: r.notes, floorCents: floorPrice(cost), safeDiscountCents: lowestSafeDiscount(cents(r.priceCents), cost) };
}

export async function setPrivate(db: Db, actor: string, id: string, p: SareePrivateInput): Promise<void> {
  await db.prepare(`INSERT INTO saree_private (saree_id, cost_cents, supplier, notes) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT(saree_id) DO UPDATE SET cost_cents = ?2, supplier = ?3, notes = ?4, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
    .bind(id, p.costCents, p.supplier, p.notes).run();
  await audit(db, { actor, action: "saree.cost", target: id }); // the amount is not logged
}

/** Price below floor needs the owner to confirm explicitly. */
export async function belowFloor(db: Db, id: string, priceCents: number): Promise<boolean> {
  const r = await db.prepare("SELECT cost_cents AS c FROM saree_private WHERE saree_id = ?").bind(id).first<{ c: number }>();
  return r ? priceCents < floorPrice(cents(r.c)) : false;
}

// ───────── Photos ─────────
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_MAX_PER_SAREE = 7;
export const PHOTO_TOTAL_CAP_BYTES = 2 * 1024 ** 3;

export async function photoUsage(db: Db): Promise<{ bytes: number }> {
  const r = await db.prepare("SELECT coalesce(sum(bytes), 0) AS bytes FROM photos").first<{ bytes: number }>();
  return { bytes: r?.bytes ?? 0 };
}

export async function addPhoto(db: Db, actor: string, p: { sareeId: string; key: string; alt: string; width: number; height: number; bytes: number }) {
  const n = await db.prepare("SELECT count(*) AS n FROM photos WHERE saree_id = ?").bind(p.sareeId).first<{ n: number }>();
  if ((n?.n ?? 0) >= PHOTO_MAX_PER_SAREE) throw new Error("too_many_photos");
  const used = await photoUsage(db);
  if (used.bytes + p.bytes > PHOTO_TOTAL_CAP_BYTES) throw new Error("storage_cap");
  const id = randomId();
  await db.prepare("INSERT INTO photos (id, saree_id, key, alt, width, height, bytes, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, p.sareeId, p.key, p.alt, p.width, p.height, p.bytes, n?.n ?? 0).run();
  await audit(db, { actor, action: "photo.add", target: p.sareeId, details: { photo: id } });
  return id;
}

export async function listPhotos(db: Db, sareeId: string) {
  const r = await db.prepare("SELECT id, key, alt, width, height, bytes, sort FROM photos WHERE saree_id = ? ORDER BY sort, created_at")
    .bind(sareeId).all<{ id: string; key: string; alt: string; width: number; height: number; bytes: number; sort: number }>();
  return r.results;
}

export async function removePhoto(db: Db, actor: string, photoId: string): Promise<string | null> {
  const row = await db.prepare("SELECT key, saree_id AS sareeId FROM photos WHERE id = ?").bind(photoId).first<{ key: string; sareeId: string }>();
  if (!row) return null;
  await db.prepare("DELETE FROM photos WHERE id = ?").bind(photoId).run();
  await audit(db, { actor, action: "photo.remove", target: row.sareeId, details: { photo: photoId } });
  return row.key;
}

export async function movePhoto(db: Db, photoId: string, sort: number): Promise<void> {
  await db.prepare("UPDATE photos SET sort = ? WHERE id = ?").bind(sort, photoId).run();
}

// ───────── Attributes ─────────
export async function listAttributes(db: Db) {
  return (await db.prepare("SELECT kind, value, sort FROM attributes ORDER BY kind, sort, value").all<{ kind: string; value: string; sort: number }>()).results;
}
export async function addAttribute(db: Db, actor: string, kind: string, value: string) {
  await db.prepare("INSERT OR IGNORE INTO attributes (kind, value) VALUES (?, ?)").bind(kind, value).run();
  await audit(db, { actor, action: "attribute.add", target: kind, details: { value } });
}
export async function removeAttribute(db: Db, actor: string, kind: string, value: string) {
  await db.prepare("DELETE FROM attributes WHERE kind = ? AND value = ?").bind(kind, value).run();
  await audit(db, { actor, action: "attribute.remove", target: kind, details: { value } });
}

// ───────── Instagram import (backfill of older posts) ─────────
export interface IgDraftInput {
  postKey: string; takenAt: string; caption: string;
  title: string; sku: string | null; priceCents: number | null;
  type: string | null; fabric: string | null; weave: string | null; bodyColour: string | null; occasion: string | null;
}
/** Value used for required fields the caption did not give. The piece stays a draft until the owner saves real values. */
export const TO_CONFIRM = "To confirm";

/** Post keys already imported, so the import page can skip them. */
export async function importedPostKeys(db: Db): Promise<string[]> {
  return (await db.prepare("SELECT post_key FROM ig_imports").all<{ post_key: string }>()).results.map((r) => r.post_key);
}

/**
 * Creates one draft saree for an Instagram post, marked "needs review" (a trigger blocks publishing until the owner saves it).
 * Returns { id, created: false } when the post was imported before.
 */
export async function createIgDraft(db: Db, actor: string, p: IgDraftInput): Promise<{ id: string | null; created: boolean }> {
  const prev = await db.prepare("SELECT saree_id FROM ig_imports WHERE post_key = ?").bind(p.postKey).first<{ saree_id: string | null }>();
  if (prev) return { id: prev.saree_id, created: false };
  const day = /^\d{4}-\d{2}-\d{2}/.test(p.takenAt) ? p.takenAt.slice(0, 10).split("-").reverse().join("-") : "";
  const title = p.title.trim().length >= 3 ? p.title.trim().slice(0, 120) : `Instagram post ${day}`.trim();
  const free = p.sku ? !(await db.prepare("SELECT 1 FROM sarees WHERE sku = ?").bind(p.sku).first()) : false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = randomId();
    const sku = free && attempt === 0 && p.sku ? p.sku : `SY-IG-${id.slice(-8)}`;
    try {
      await db.batch([
        db.prepare(`INSERT INTO sarees (id, sku, slug, title, type, fabric, weave, body_colour, occasion, price_cents, source, needs_review, import_note)
          VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'instagram', 1, ?11)`)
          .bind(id, sku, slugify(title, sku), title, p.type ?? TO_CONFIRM, p.fabric ?? TO_CONFIRM, p.weave ?? "", p.bodyColour ?? TO_CONFIRM,
            p.occasion ?? "", p.priceCents ?? 100, p.caption.slice(0, 2200)),
        db.prepare("INSERT INTO ig_imports (post_key, saree_id) VALUES (?, ?)").bind(p.postKey, id),
      ]);
      await audit(db, { actor, action: "saree.import_instagram", target: id, details: { sku } });
      return { id, created: true };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("post_key") || msg.includes("ig_imports")) {
        const again = await db.prepare("SELECT saree_id FROM ig_imports WHERE post_key = ?").bind(p.postKey).first<{ saree_id: string | null }>();
        return { id: again?.saree_id ?? null, created: false };
      }
      if (!msg.includes("UNIQUE")) throw e;
    }
  }
  throw new Error("sku_retry");
}

// ───────── Review queue and bulk actions ─────────
/** Counts for the inventory filter chips. */
export async function inventoryCounts(db: Db): Promise<Record<string, number>> {
  const rows = (await db.prepare("SELECT status AS k, count(*) AS n FROM sarees GROUP BY status UNION ALL SELECT 'review', count(*) FROM sarees WHERE needs_review = 1 UNION ALL SELECT 'all', count(*) FROM sarees")
    .all<{ k: string; n: number }>()).results;
  return Object.fromEntries(rows.map((r) => [r.k, r.n]));
}

/** The saved row as editable input, so a partial edit can be merged and re-validated with the normal rules. */
const asInput = (s: AdminSaree): Record<string, unknown> => ({
  sku: s.sku, slug: s.slug, title: s.title, story: s.story, type: s.type, fabric: s.fabric, weave: s.weave, origin: s.origin,
  bodyColour: s.bodyColour, borderColour: s.borderColour, design: s.design, occasion: s.occasion, zari: s.zari, blouse: s.blouse,
  lengthCm: s.lengthCm, weightG: s.weightG, priceCents: s.priceCents, location: s.location,
});

export type QuickEdit = Partial<Pick<SareeInput, "title" | "priceCents" | "type" | "fabric" | "bodyColour" | "occasion">>;

/** Why a draft is not ready to approve, or null. Placeholders left by the Instagram import must be replaced first. */
export function notReady(s: Pick<SareeInput, "type" | "fabric" | "bodyColour" | "priceCents">): string | null {
  const open = (["type", "fabric", "bodyColour"] as const).filter((k) => s[k] === TO_CONFIRM);
  if (open.length) return `still "${TO_CONFIRM}": ${open.map((k) => (k === "bodyColour" ? "colour" : k)).join(", ")}`;
  if (s.priceCents <= 100) return "price is the S$1.00 placeholder";
  return null;
}

/**
 * Saves quick edits and marks the piece reviewed (the same as opening it and pressing Save), then optionally publishes it.
 * Returns null on success, or a short reason the piece was skipped.
 */
export async function approveDraft(db: Db, actor: string, id: string, edits: QuickEdit, publishAs: "" | "available" | "coming_soon"): Promise<string | null> {
  const cur = await getAdmin(db, id);
  if (!cur) return "not found";
  const parsed = sareeInput.safeParse({ ...asInput(cur), ...edits });
  if (!parsed.success) return "check the price and details";
  const reason = notReady(parsed.data);
  if (reason) return reason;
  await updateSaree(db, actor, id, cur.version, parsed.data);
  if (publishAs && cur.status !== publishAs) {
    if (!SAREE_TRANSITIONS[cur.status].includes(publishAs)) return `saved, but a ${cur.status} piece cannot become ${publishAs}`;
    await setSareeStatus(db, actor, id, publishAs);
  }
  return null;
}

/** Re-reads the saved Instagram caption with the current attribute lists and fills only fields still empty or "To confirm". */
export async function rereadCaption(db: Db, actor: string, id: string): Promise<boolean> {
  const cur = await getAdmin(db, id);
  if (!cur || !cur.importNote || cur.needsReview !== 1) return false;
  const attrs = await listAttributes(db);
  const of = (kind: string) => attrs.filter((a) => a.kind === kind).map((a) => a.value);
  const h = captionHints(cur.importNote, { type: of("type"), fabric: of("fabric"), weave: of("weave"), colour: of("body_colour"), occasion: of("occasion") });
  const fill = (now: string, hint: string | null) => (hint && (now === TO_CONFIRM || now === "") ? hint : now);
  const next = {
    type: fill(cur.type, h.type), fabric: fill(cur.fabric, h.fabric), weave: fill(cur.weave, h.weave),
    bodyColour: fill(cur.bodyColour, h.bodyColour), occasion: fill(cur.occasion, h.occasion),
    priceCents: cur.priceCents <= 100 && h.priceCents ? h.priceCents : cur.priceCents,
  };
  if (next.type === cur.type && next.fabric === cur.fabric && next.weave === cur.weave && next.bodyColour === cur.bodyColour
    && next.occasion === cur.occasion && next.priceCents === cur.priceCents) return false;
  // Direct update (keeps needs_review = 1: the owner still checks the piece).
  if (!(await wrote(db.prepare(`UPDATE sarees SET type = ?2, fabric = ?3, weave = ?4, body_colour = ?5, occasion = ?6, price_cents = ?7,
    version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND version = ?8 RETURNING 1`)
    .bind(id, next.type, next.fabric, next.weave, next.bodyColour, next.occasion, next.priceCents, cur.version)))) return false;
  await audit(db, { actor, action: "saree.reread_caption", target: id });
  return true;
}
