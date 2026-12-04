/** Parse and apply shop filters from URL query params (shareable, cacheable). Unknown values are ignored. */
import { FILTERS, PRICE_BANDS, type FilterKey, type Saree } from "../data/catalogue.ts";

export type Sort = "newest" | "price-asc" | "price-desc";
export interface ShopQuery {
  filters: Partial<Record<FilterKey, string[]>>;
  band: string | null;
  available: boolean;
  q: string;
  sort: Sort;
  page: number;
}

const SORTS: readonly Sort[] = ["newest", "price-asc", "price-desc"];
export const PAGE_SIZE = 12;

export function parseQuery(params: URLSearchParams): ShopQuery {
  const filters: ShopQuery["filters"] = {};
  for (const key of Object.keys(FILTERS) as FilterKey[]) {
    const allowed = FILTERS[key] as readonly string[];
    const values = params.getAll(key).filter((v) => allowed.includes(v));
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

const ORDER: Record<Saree["status"], number> = { available: 0, reserved: 1, coming_soon: 2, sold: 3 };

export function applyQuery(all: readonly Saree[], q: ShopQuery): Saree[] {
  const needle = q.q.toLowerCase();
  const band = PRICE_BANDS.find((b) => b.id === q.band);
  const out = all.filter((s) => {
    for (const [key, values] of Object.entries(q.filters) as [FilterKey, string[]][]) {
      if (!values.includes(s[key])) return false;
    }
    if (band && (s.price < band.min || s.price > band.max)) return false;
    if (q.available && s.status !== "available") return false;
    if (needle) {
      const hay = `${s.title} ${s.sku} ${s.fabric} ${s.bodyColour} ${s.type}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  out.sort((a, b) => {
    const byStatus = ORDER[a.status] - ORDER[b.status]; // sold pieces last
    if (byStatus) return byStatus;
    if (q.sort === "price-asc") return a.price - b.price;
    if (q.sort === "price-desc") return b.price - a.price;
    return b.addedAt.localeCompare(a.addedAt);
  });
  return out;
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
