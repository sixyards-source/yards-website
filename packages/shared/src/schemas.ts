/** Input schemas. Every route validates with these; unknown fields are rejected (.strict()). */
import { z } from "zod";
import { SAREE_STATUSES } from "./states.ts";

const text = (max: number) => z.string().trim().max(max);
const line = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^\P{Cc}*$/u, "No control characters");

export const sgPhone = z.string().trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .transform((v) => (v.startsWith("+65") ? v.slice(3) : v))
  .pipe(z.string().regex(/^[3689]\d{7}$/, "Enter an 8-digit Singapore number"));

export const postalCode = z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit postal code");

export const sku = z.string().trim().toUpperCase().regex(/^SY-[A-Z0-9-]{1,17}$/, "SKU looks like SY-123");
export const slug = z.string().trim().toLowerCase().max(80).regex(/^[a-z0-9-]+$/).refine((v) => !/^-|-$|--/.test(v), "Invalid slug");
export const centsInt = z.coerce.number().int().min(0).max(10_000_000);

export const sareeInput = z.object({
  sku,
  slug: slug.optional(),
  title: line(3, 120),
  story: text(2000).default(""),
  type: line(1, 60),
  fabric: line(1, 60),
  weave: text(60).default(""),
  origin: text(60).default(""),
  bodyColour: line(1, 60),
  borderColour: text(60).default(""),
  design: text(60).default(""),
  occasion: text(60).default(""),
  zari: text(60).default(""),
  blouse: text(60).default(""),
  lengthCm: z.coerce.number().int().min(400).max(1000).default(630),
  weightG: z.coerce.number().int().min(50).max(5000).nullable().default(null),
  priceCents: centsInt.min(100),
  location: z.enum(["SG", "IN"]).default("SG"),
}).strict();
export type SareeInput = z.infer<typeof sareeInput>;

export const sareePrivateInput = z.object({
  costCents: centsInt,
  supplier: text(120).default(""),
  notes: text(2000).default(""),
}).strict();
export type SareePrivateInput = z.infer<typeof sareePrivateInput>;

export const statusChange = z.object({
  status: z.enum(SAREE_STATUSES),
  reason: text(200).default(""),
}).strict();

export const checkoutInput = z.object({
  items: z.array(z.string().regex(/^[0-9A-Z]{26}$/)).min(1).max(10),
  name: line(1, 120),
  phone: sgPhone,
  delivery: z.enum(["ship", "collect"]).default("ship"),
  line1: text(120).default(""),
  line2: text(120).default(""),
  postalCode: z.union([postalCode, z.literal("")]).default(""),
  note: text(500).default(""),
  acceptTerms: z.literal(true, { error: "Please accept the terms" }),
  newsletter: z.boolean().default(false),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
}).strict().superRefine((v, ctx) => {
  if (v.delivery === "ship") {
    if (!v.line1) ctx.addIssue({ code: "custom", path: ["line1"], message: "Enter your address" });
    if (!v.postalCode) ctx.addIssue({ code: "custom", path: ["postalCode"], message: "Enter a 6-digit postal code" });
  }
});
export type CheckoutInput = z.infer<typeof checkoutInput>;

export const trackInput = z.object({
  order: z.string().trim().regex(/^\d{4,7}$/, "Enter your order number"),
  phone: sgPhone,
}).strict();

export const addressInput = z.object({
  label: text(40).default(""),
  line1: line(1, 120),
  line2: text(120).default(""),
  postalCode,
}).strict();

export const enquiryInput = z.object({
  kind: z.enum(["saree", "appointment", "general"]),
  sareeId: z.string().regex(/^[0-9A-Z]{26}$/).optional(),
  name: line(1, 120),
  phone: sgPhone,
  message: line(1, 1000),
  preferredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  consent: z.literal(true, { error: "Please agree so we can reply" }),
}).strict();

export const reviewInput = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  body: line(1, 1000),
  displayName: line(1, 40),
}).strict();

export const refundInput = z.object({
  amountCents: centsInt.min(1),
  reference: text(60).default(""),
  reason: line(1, 200),
  kind: z.enum(["full", "partial", "goodwill"]),
}).strict();

/** Flatten zod issues into { field: message } for forms. Never echoes input values. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".") || "_";
    out[k] ??= i.message;
  }
  return out;
}

export { z };

export const NEWSLETTER_INTERESTS = ["new_arrivals", "events", "pop_ups"] as const;
export const subscribeInput = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address"),
  interests: z.array(z.enum(NEWSLETTER_INTERESTS)).max(3).default([]),
  consent: z.literal(true, { error: "Please tick the box to subscribe" }),
}).strict();
