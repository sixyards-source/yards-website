/**
 * Public catalogue reads. Explicit column list only: no cost, supplier, notes or PII.
 * The leak test (test/leak.test.ts) fails if any public SQL mentions a private table or column.
 */
import type { Cents } from "@sy/shared";
import type { Db } from "./db.ts";

export type PublicStatus = "available" | "reserved" | "sold" | "coming_soon";
export type Location = "SG" | "IN";

export const FILTER_KINDS = {
  type: "type",
  fabric: "fabric",
  bodyColour: "body_colour",
  borderColour: "border_colour",
  design: "design",
  occasion: "occasion",
  zari: "zari",
  blouse: "blouse",
} as const;
export type FilterKey = keyof typeof FILTER_KINDS;

export interface Saree {
  id: string;
  sku: string;
  slug: string;
  title: string;
  story: string;
  type: string;
  fabric: string;
  weave: string;
  origin: string;
  bodyColour: string;
  borderColour: string;
  design: string;
  occasion: string;
  zari: string;
  blouse: string;
  lengthM: number;
  weightG: number | null;
  price: Cents;
  status: PublicStatus;
  location: Location;
  addedAt: string;
  cover: Photo | null;
  cover2: Photo | null;
}

export interface Photo {
  key: string;
  alt: string;
  width: number;
  height: number;
}

/** Statuses the public may see. Draft, withdrawn and returned pieces are never listed. */
export const PUBLIC_STATUSES: readonly PublicStatus[] = ["available", "reserved", "sold", "coming_soon"];

export const PUBLIC_COLUMNS = `s.id, s.sku, s.slug, s.title, s.story, s.type, s.fabric, s.weave, s.origin,
  s.body_colour, s.border_colour, s.design, s.occasion, s.zari, s.blouse, s.length_cm, s.weight_g,
  s.price_cents, s.status, s.location, s.published_at,
  (SELECT json_object('key', p.key, 'alt', p.alt, 'width', p.width, 'height', p.height)
     FROM photos p WHERE p.saree_id = s.id ORDER BY p.sort, p.created_at LIMIT 1) AS cover,
  (SELECT json_object('key', p.key, 'alt', p.alt, 'width', p.width, 'height', p.height)
     FROM photos p WHERE p.saree_id = s.id ORDER BY p.sort, p.created_at LIMIT 1 OFFSET 1) AS cover2`;

const PUBLIC_WHERE = `s.status IN ('available','reserved','sold','coming_soon') AND s.published_at IS NOT NULL`;

interface Row {
  id: string; sku: string; slug: string; title: string; story: string; type: string; fabric: string;
  weave: string; origin: string; body_colour: string; border_colour: string; design: string;
  occasion: string; zari: string; blouse: string; length_cm: number; weight_g: number | null;
  price_cents: number; status: PublicStatus; location: Location; published_at: string; cover: string | null; cover2: string | null;
}

const toSaree = (r: Row): Saree => ({
  id: r.id, sku: r.sku, slug: r.slug, title: r.title, story: r.story, type: r.type, fabric: r.fabric,
  weave: r.weave, origin: r.origin, bodyColour: r.body_colour, borderColour: r.border_colour,
  design: r.design, occasion: r.occasion, zari: r.zari, blouse: r.blouse,
  lengthM: r.length_cm / 100, weightG: r.weight_g, price: r.price_cents as Cents,
  status: r.status, location: r.location, addedAt: r.published_at.slice(0, 10),
  cover: r.cover ? (JSON.parse(r.cover) as Photo) : null,
  cover2: r.cover2 ? (JSON.parse(r.cover2) as Photo) : null,
});

export type Sort = "newest" | "oldest" | "price-asc" | "price-desc" | "title-asc" | "title-desc";
export interface ListQuery {
  filters: Partial<Record<FilterKey, string[]>>;
  minCents: number | null;
  maxCents: number | null;
  availableOnly: boolean;
  q: string;
  sort: Sort;
  limit: number;
  offset: number;
}

const json = (v: string[] | undefined): string | null => (v && v.length ? JSON.stringify(v) : null);

/** Constant SQL: optional filters are passed as JSON arrays and expanded with json_each. */
const LIST_SQL = `
  FROM sarees s
  WHERE ${PUBLIC_WHERE}
    AND (?1 IS NULL OR s.type IN (SELECT value FROM json_each(?1)))
    AND (?2 IS NULL OR s.fabric IN (SELECT value FROM json_each(?2)))
    AND (?3 IS NULL OR s.body_colour IN (SELECT value FROM json_each(?3)))
    AND (?4 IS NULL OR s.border_colour IN (SELECT value FROM json_each(?4)))
    AND (?5 IS NULL OR s.design IN (SELECT value FROM json_each(?5)))
    AND (?6 IS NULL OR s.occasion IN (SELECT value FROM json_each(?6)))
    AND (?7 IS NULL OR s.zari IN (SELECT value FROM json_each(?7)))
    AND (?8 IS NULL OR s.blouse IN (SELECT value FROM json_each(?8)))
    AND (?9 IS NULL OR s.price_cents >= ?9)
    AND (?10 IS NULL OR s.price_cents <= ?10)
    AND (?11 = 0 OR s.status = 'available')
    AND (?12 = '' OR instr(lower(s.title || ' ' || s.sku || ' ' || s.type || ' ' || s.fabric || ' ' || s.body_colour), lower(?12)) > 0)`;

const ORDER_SQL = `ORDER BY CASE s.status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 WHEN 'coming_soon' THEN 2 ELSE 3 END,
  CASE WHEN ?13 = 'price-asc' THEN s.price_cents END ASC,
  CASE WHEN ?13 = 'price-desc' THEN s.price_cents END DESC,
  CASE WHEN ?13 = 'title-asc' THEN lower(s.title) END ASC,
  CASE WHEN ?13 = 'title-desc' THEN lower(s.title) END DESC,
  CASE WHEN ?13 = 'oldest' THEN s.published_at END ASC,
  s.published_at DESC, s.id`;

const SQL_LIST_ROWS = `SELECT ${PUBLIC_COLUMNS} ${LIST_SQL} ${ORDER_SQL} LIMIT ?14 OFFSET ?15`;
const SQL_LIST_COUNT = `SELECT count(*) AS n ${LIST_SQL}`;
const SQL_LATEST = `SELECT ${PUBLIC_COLUMNS} FROM sarees s WHERE ${PUBLIC_WHERE} AND s.status IN ('available','reserved','coming_soon')
  ORDER BY s.published_at DESC LIMIT ?`;
const SQL_BY_SLUG = `SELECT ${PUBLIC_COLUMNS} FROM sarees s WHERE ${PUBLIC_WHERE} AND s.slug = ?`;
const SQL_BY_IDS = `SELECT ${PUBLIC_COLUMNS} FROM sarees s WHERE ${PUBLIC_WHERE} AND s.id IN (SELECT value FROM json_each(?))`;
const SQL_RELATED = `SELECT ${PUBLIC_COLUMNS} FROM sarees s WHERE ${PUBLIC_WHERE} AND s.id <> ?1
  AND s.status IN ('available','coming_soon') ORDER BY (s.type = ?2) DESC, (s.fabric = ?3) DESC, s.published_at DESC LIMIT ?4`;
const SQL_SITEMAP = `SELECT s.slug, s.updated_at FROM sarees s WHERE ${PUBLIC_WHERE} ORDER BY s.published_at DESC LIMIT 5000`;

export async function listSarees(db: Db, q: ListQuery): Promise<{ items: Saree[]; total: number }> {
  const f = q.filters;
  const args = [
    json(f.type), json(f.fabric), json(f.bodyColour), json(f.borderColour), json(f.design),
    json(f.occasion), json(f.zari), json(f.blouse), q.minCents, q.maxCents, q.availableOnly ? 1 : 0, q.q,
  ];
  const [rows, count] = await Promise.all([
    db.prepare(SQL_LIST_ROWS)
      .bind(...args, q.sort, q.limit, q.offset).all<Row>(),
    db.prepare(SQL_LIST_COUNT).bind(...args).first<{ n: number }>(),
  ]);
  return { items: rows.results.map(toSaree), total: count?.n ?? 0 };
}

export async function latestSarees(db: Db, limit: number): Promise<Saree[]> {
  const r = await db.prepare(SQL_LATEST).bind(limit).all<Row>();
  return r.results.map(toSaree);
}

export async function sareeBySlug(db: Db, slug: string): Promise<Saree | null> {
  const r = await db.prepare(SQL_BY_SLUG).bind(slug).first<Row>();
  return r ? toSaree(r) : null;
}

export async function sareesByIds(db: Db, ids: string[]): Promise<Saree[]> {
  if (!ids.length) return [];
  const r = await db.prepare(SQL_BY_IDS)
    .bind(JSON.stringify(ids.slice(0, 50))).all<Row>();
  return r.results.map(toSaree);
}

export async function relatedSarees(db: Db, s: Saree, limit = 4): Promise<Saree[]> {
  const r = await db.prepare(SQL_RELATED)
    .bind(s.id, s.type, s.fabric, limit).all<Row>();
  return r.results.map(toSaree);
}

export async function photosFor(db: Db, sareeId: string): Promise<Photo[]> {
  const r = await db.prepare(`SELECT p.key, p.alt, p.width, p.height FROM photos p WHERE p.saree_id = ? ORDER BY p.sort, p.created_at LIMIT 12`)
    .bind(sareeId).all<Photo>();
  return r.results;
}

export type Facets = Record<FilterKey, string[]>;

export async function facets(db: Db): Promise<Facets> {
  const r = await db.prepare(`SELECT kind, value FROM attributes ORDER BY kind, sort, value`).all<{ kind: string; value: string }>();
  const out = Object.fromEntries(Object.keys(FILTER_KINDS).map((k) => [k, [] as string[]])) as unknown as Facets;
  const byKind = new Map(Object.entries(FILTER_KINDS).map(([k, v]) => [v as string, k as FilterKey]));
  for (const row of r.results) {
    const key = byKind.get(row.kind);
    if (key) out[key].push(row.value);
  }
  return out;
}

export async function sitemapEntries(db: Db): Promise<{ slug: string; updatedAt: string }[]> {
  const r = await db.prepare(SQL_SITEMAP)
    .all<{ slug: string; updated_at: string }>();
  return r.results.map((x) => ({ slug: x.slug, updatedAt: x.updated_at }));
}
