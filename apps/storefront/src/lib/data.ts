/** Page-side data access. D1 via the DB binding; small per-isolate caches keep reads under free limits. */
import { env } from "cloudflare:workers";
import { facets as loadFacets, getSettings, type Facets, type Settings, type Db } from "@sy/db";

export const db = (): Db => env.DB;

const TTL_MS = 60_000;
let facetCache: { at: number; value: Facets } | null = null;
let settingsCache: { at: number; value: Settings } | null = null;

export async function facets(): Promise<Facets> {
  if (facetCache && Date.now() - facetCache.at < TTL_MS) return facetCache.value;
  facetCache = { at: Date.now(), value: await loadFacets(db()) };
  return facetCache.value;
}

export async function settings(): Promise<Settings> {
  if (settingsCache && Date.now() - settingsCache.at < TTL_MS) return settingsCache.value;
  settingsCache = { at: Date.now(), value: await getSettings(db()) };
  return settingsCache.value;
}

/** Public photo URL. Served same-origin from R2 by the worker (/img/...), so CSP stays 'self'. */
export const imgUrl = (key: string): string => `/img/${key.split("/").map(encodeURIComponent).join("/")}`;
