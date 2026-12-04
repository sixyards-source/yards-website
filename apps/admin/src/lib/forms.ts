import { sareeInput, fieldErrors, parseSGD } from "@sy/shared";

/** Converts the inventory form into validated input. Price is typed in S$ and stored in cents. */
export function parseSareeForm(f: Record<string, string>) {
  let priceCents: number = NaN;
  try { priceCents = parseSGD(f.priceSGD ?? ""); } catch { /* reported below */ }
  const { priceSGD: _p, version: _v, weightG, slug, ...rest } = f;
  const parsed = sareeInput.safeParse({ ...rest, priceCents, weightG: weightG ? weightG : null, ...(slug ? { slug } : {}) });
  return parsed.success ? { ok: true as const, data: parsed.data } : { ok: false as const, errors: fieldErrors(parsed.error) };
}
