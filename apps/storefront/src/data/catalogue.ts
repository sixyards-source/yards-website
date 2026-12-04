/**
 * Placeholder catalogue for Step 1 design work. Obviously fake: replaced by D1 in Step 2.
 * No real photos, names or prices of the owner's stock appear here.
 */
import { cents, formatSGD, type Cents } from "@sy/shared";

export type Status = "available" | "reserved" | "sold" | "coming_soon";
export type Location = "SG" | "IN";

export interface Saree {
  sku: string;
  slug: string;
  title: string;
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
  weightG: number;
  price: Cents;
  status: Status;
  location: Location;
  addedAt: string; // YYYY-MM-DD
  story: string;
  photoCount: number;
}

export const FILTERS = {
  type: ["Banarasi", "Kanjivaram", "Chanderi", "Tussar", "Linen", "Mysore crepe"],
  fabric: ["Silk", "Silk blend", "Cotton", "Linen", "Georgette", "Organza"],
  bodyColour: ["Red", "Maroon", "Green", "Blue", "Pink", "Yellow", "Black", "Ivory"],
  borderColour: ["Gold", "Silver", "Contrast", "Self"],
  design: ["Buta", "Floral", "Nath motif", "Checks", "Stripes", "Plain"],
  occasion: ["Wedding", "Festive", "Workwear", "Everyday", "Evening"],
  zari: ["Gold zari", "Silver zari", "Copper zari", "No zari"],
  blouse: ["Running blouse", "No blouse"],
} as const;

export type FilterKey = keyof typeof FILTERS;

export const FILTER_LABELS: Record<FilterKey, string> = {
  type: "Type", fabric: "Fabric", bodyColour: "Body colour", borderColour: "Border colour",
  design: "Design", occasion: "Occasion", zari: "Zari", blouse: "Blouse",
};

const pick = <T,>(list: readonly T[], i: number): T => list[i % list.length] as T;

const STATUSES: Status[] = ["available", "available", "available", "reserved", "sold", "coming_soon"];

export const SAREES: Saree[] = Array.from({ length: 24 }, (_, i) => {
  const n = i + 1;
  const type = pick(FILTERS.type, i);
  const body = pick(FILTERS.bodyColour, i * 3 + 1);
  const status = pick(STATUSES, i);
  return {
    sku: `SY-DEMO-${String(n).padStart(3, "0")}`,
    slug: `demo-${n}`,
    title: `Sample ${type} saree ${n}`,
    type,
    fabric: pick(FILTERS.fabric, i + 2),
    weave: i % 2 ? "Handwoven" : "Powerloom",
    origin: pick(["Varanasi", "Kanchipuram", "Chanderi", "Bhagalpur"], i),
    bodyColour: body,
    borderColour: pick(FILTERS.borderColour, i),
    design: pick(FILTERS.design, i + 1),
    occasion: pick(FILTERS.occasion, i),
    zari: pick(FILTERS.zari, i),
    blouse: pick(FILTERS.blouse, i),
    lengthM: 6.3,
    weightG: 550 + (i % 5) * 50,
    price: cents((68 + (i * 17) % 160) * 100),
    status,
    location: status === "coming_soon" ? "IN" : "SG",
    addedAt: `2026-11-${String(28 - (i % 27)).padStart(2, "0")}`,
    story: "Placeholder text. The owner's own description of this piece goes here: what makes it special, how it drapes, and when to wear it.",
    photoCount: 7,
  };
});

export function findSaree(slug: string): Saree | undefined {
  return SAREES.find((s) => s.slug === slug);
}

export const price = (s: Saree): string => formatSGD(s.price);

export const STATUS_LABEL: Record<Status, string> = {
  available: "Available", reserved: "Reserved", sold: "Sold", coming_soon: "Coming soon",
};

export const PRICE_BANDS = [
  { id: "u100", label: "Under S$100", min: 0, max: 9999 },
  { id: "100-150", label: "S$100 – S$150", min: 10000, max: 15000 },
  { id: "o150", label: "Over S$150", min: 15001, max: Number.MAX_SAFE_INTEGER },
] as const;
