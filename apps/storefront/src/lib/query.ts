/** Parse shop filters from URL query params (shareable, cacheable). Unknown values are ignored. */
import type { Facets, FilterKey, ListQuery, Sort } from "@sy/db";
import { PRICE_BANDS } from "../data/catalogue.ts";

export interface ShopQuery {
  filters: Partial<Record<FilterKey, string[]>>;
  band: string | null;
  available: boolean;
  q: string;
  sort: Sort;
  page: number;
}

const SORTS: readonly Sort[] = ["newest", "oldest", "price-asc", "price-desc", "title-asc", "title-desc"];
export const PAGE_SIZE = 12;

export function parseQuery(params: URLSearchParams, facets: Facets): ShopQuery {
  const filters: ShopQuery["filters"] = {};
  for (const key of Object.keys(facets) as FilterKey[]) {
    const values = params.getAll(key).filter((v) => facets[key].includes(v));
    if (values.length) filters[key] = [...new Set(values)];
  }
  const bandParam = params.get("price");
  const band = PRICE_BANDS.some((b) => b.id === bandParam) ? bandParam : null;
  const sortParam = params.get("sort") as Sort | null;
  const page = Math.max(1, Math.min(999, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  return {
    filters,
    band,
    available: params.get("available") === "1",
    q: (params.get("q") ?? "").trim().slice(0, 80),
    sort: sortParam && SORTS.includes(sortParam) ? sortParam : "newest",
    page,
  };
}

export function toListQuery(q: ShopQuery, page: number): ListQuery {
  const band = PRICE_BANDS.find((b) => b.id === q.band);
  return {
    filters: q.filters,
    minCents: band ? band.min : null,
    maxCents: band ? band.max : null,
    availableOnly: q.available,
    q: q.q,
    sort: q.sort,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
}

/** Build a URL for the shop with one change applied, keeping the rest. */
export function withParam(url: URL, key: string, value: string | null, toggle = false): string {
  const next = new URL(url);
  next.searchParams.delete("page");
  if (toggle && value !== null) {
    const values = next.searchParams.getAll(key);
    next.searchParams.delete(key);
    const kept = values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
    for (const v of kept) next.searchParams.append(key, v);
  } else if (value === null) {
    next.searchParams.delete(key);
  } else {
    next.searchParams.set(key, value);
  }
  return `${next.pathname}${next.search}`;
}
