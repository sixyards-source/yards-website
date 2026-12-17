/** Stories (blog). Public reads see published posts only; staff manage drafts in admin. */
import { randomId } from "@sy/shared";
import { wrote, type Db } from "./db.ts";
import { audit } from "./audit.ts";

export interface Post { id: string; slug: string; title: string; summary: string; body: string; status: "draft" | "published"; publishedAt: string | null; updatedAt: string }

const COLS = `id, slug, title, summary, body, status, published_at AS publishedAt, updated_at AS updatedAt`;
const SQL_PUBLISHED = `SELECT ${COLS} FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT ?`;
const SQL_BY_SLUG = `SELECT ${COLS} FROM posts WHERE status = 'published' AND slug = ?`;
const SQL_ADMIN = `SELECT ${COLS} FROM posts ORDER BY updated_at DESC LIMIT 200`;
const SQL_ONE = `SELECT ${COLS} FROM posts WHERE id = ?`;

export const publishedPosts = async (db: Db, limit = 50): Promise<Post[]> => (await db.prepare(SQL_PUBLISHED).bind(limit).all<Post>()).results;
export const postBySlug = (db: Db, slug: string): Promise<Post | null> => db.prepare(SQL_BY_SLUG).bind(slug).first<Post>();
export const adminPosts = async (db: Db): Promise<Post[]> => (await db.prepare(SQL_ADMIN).all<Post>()).results;
export const adminPost = (db: Db, id: string): Promise<Post | null> => db.prepare(SQL_ONE).bind(id).first<Post>();

export const postSlug = (title: string): string =>
  title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "story";

export interface PostInput { title: string; summary: string; body: string; status: "draft" | "published" }

/** Creates (id null) or updates a post. Publishing sets published_at once; unpublishing keeps it for a later re-publish. */
export async function savePost(db: Db, actor: string, id: string | null, p: PostInput): Promise<string> {
  const now = new Date().toISOString();
  if (id) {
    const r = await db.prepare(`UPDATE posts SET title = ?2, summary = ?3, body = ?4, status = ?5,
      published_at = CASE WHEN ?5 = 'published' THEN coalesce(published_at, ?6) ELSE published_at END, updated_at = ?6 WHERE id = ?1 RETURNING 1`)
      .bind(id, p.title, p.summary, p.body, p.status, now);
    if (!(await wrote(r))) throw new Error("not_found");
  } else {
    id = randomId();
    const base = postSlug(p.title);
    let slug = base;
    for (let n = 2; await db.prepare("SELECT 1 AS x FROM posts WHERE slug = ?").bind(slug).first(); n++) slug = `${base.slice(0, 74)}-${n}`;
    await db.prepare(`INSERT INTO posts (id, slug, title, summary, body, status, published_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, CASE WHEN ?6 = 'published' THEN ?7 END, ?7)`)
      .bind(id, slug, p.title, p.summary, p.body, p.status, now).run();
  }
  await audit(db, { actor, action: "post.save", target: id, details: { status: p.status } });
  return id;
}

export async function deletePost(db: Db, actor: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
  await audit(db, { actor, action: "post.delete", target: id });
}

export const postSitemap = async (db: Db) =>
  (await db.prepare("SELECT slug, updated_at AS updatedAt FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 1000").all<{ slug: string; updatedAt: string }>()).results;
