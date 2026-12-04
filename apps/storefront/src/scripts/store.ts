/** Device-only lists (guest bag, wishlist, recently viewed). Signed-in wishlists also sync to the account. */
export interface Item { id: string; slug: string; title: string; price: string; sku: string }

const KEYS = { bag: "sy.bag", wish: "sy.wish", recent: "sy.recent" } as const;
export type ListName = keyof typeof KEYS;
const LIMITS: Record<ListName, number> = { bag: 10, wish: 100, recent: 12 };

function isItem(v: unknown): v is Item {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === "string" && /^[0-9A-Z]{26}$/.test(o.id) &&
    ["slug", "title", "price", "sku"].every((k) => typeof o[k] === "string" && (o[k] as string).length < 200);
}

export function read(list: ListName): Item[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEYS[list]) ?? "[]");
    return Array.isArray(raw) ? raw.filter(isItem).slice(0, LIMITS[list]) : [];
  } catch {
    return [];
  }
}

function write(list: ListName, items: Item[]): void {
  try {
    localStorage.setItem(KEYS[list], JSON.stringify(items.slice(0, LIMITS[list])));
  } catch {
    /* storage unavailable (private mode): lists simply do not persist */
  }
  document.dispatchEvent(new CustomEvent("sy:lists"));
}

export function has(list: ListName, slug: string): boolean {
  return read(list).some((i) => i.slug === slug);
}

export function add(list: ListName, item: Item): void {
  write(list, [item, ...read(list).filter((i) => i.slug !== item.slug)]);
}

export function remove(list: ListName, slug: string): void {
  write(list, read(list).filter((i) => i.slug !== slug));
}

export function toggle(list: ListName, item: Item): boolean {
  if (has(list, item.slug)) { remove(list, item.slug); return false; }
  add(list, item); return true;
}
