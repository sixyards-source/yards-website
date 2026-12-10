/** UI labels and helpers for the catalogue. Data comes from D1 (@sy/db). */
import { formatSGD } from "@sy/shared";
import type { Saree, PublicStatus, FilterKey } from "@sy/db";

export type { Saree, FilterKey };
export type Status = PublicStatus;

export const FILTER_LABELS: Record<FilterKey, string> = {
  type: "Type", fabric: "Fabric", bodyColour: "Body colour", borderColour: "Border colour",
  design: "Design", occasion: "Occasion", zari: "Zari", blouse: "Blouse",
};

export const price = (s: Pick<Saree, "price">): string => formatSGD(s.price);

export const STATUS_LABEL: Record<Status, string> = {
  available: "Available", reserved: "Reserved", sold: "Sold", coming_soon: "Coming soon",
};

export const PRICE_BANDS = [
  { id: "u100", label: "Under S$100", min: 0, max: 9999 },
  { id: "100-150", label: "S$100 – S$150", min: 10000, max: 15000 },
  { id: "o150", label: "Over S$150", min: 15001, max: null },
] as const;
