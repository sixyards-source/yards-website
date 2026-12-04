/** Route guards and small form helpers for admin pages. */
import type { AstroGlobal } from "astro";
import { can, STEP_UP, type Action } from "@sy/shared";

/** Returns a Response to send instead of the page when the staff member may not do `action`. */
export function guard(Astro: AstroGlobal, action: Action): Response | null {
  const { staff, steppedUp } = Astro.locals;
  if (!can({ role: staff.role, active: true }, action)) {
    return new Response("You do not have access to this page.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (STEP_UP.has(action) && !steppedUp) {
    const next = `${Astro.url.pathname}${Astro.url.search}`;
    return Astro.redirect(`/stepup?${new URLSearchParams({ next })}`, 303);
  }
  return null;
}

export const allowed = (Astro: AstroGlobal, action: Action): boolean => can({ role: Astro.locals.staff.role, active: true }, action);

export async function form(request: Request): Promise<Record<string, string>> {
  const fd = await request.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** Fixed flash messages: the URL only carries a key, never text that gets reflected. */
export const FLASH: Record<string, string> = {
  saved: "Saved.", created: "Created.", imported: "Import complete.", paid: "Payment confirmed. The pieces are now sold.",
  rejected: "Order cancelled and pieces released.", extended: "Hold extended.", status: "Status updated.", refunded: "Refund recorded.",
  held: "Piece held.", released: "Hold released.", photo: "Photo added.", removed: "Removed.", stepped: "Verified for 15 minutes.",
  reversed: "Order reversed. Pieces marked returned for inspection.", merged: "Customers merged.", published: "Published.",
};

export const flash = (Astro: AstroGlobal): string | null => FLASH[Astro.url.searchParams.get("ok") ?? ""] ?? null;

export const errText = (e: unknown): string => {
  const code = e instanceof Error ? e.message : "error";
  const map: Record<string, string> = {
    stale: "Someone else saved this first. Reload and try again.",
    not_available: "One or more pieces are not available.",
    bad_state: "That action is not possible in the current state.",
    amount: "That amount is more than what is left to refund.",
    use_reservations: "Reserved pieces change through orders or holds.",
    too_many_photos: "A piece can have at most 7 photos.",
    storage_cap: "Photo storage limit reached (2 GB). Remove old photos first.",
    not_found: "Not found.",
  };
  if (code.startsWith("Illegal")) return "That status change is not allowed.";
  if (code.includes("UNIQUE") && code.includes("sku")) return "That SKU already exists.";
  if (code.includes("UNIQUE") && code.includes("slug")) return "That web address (slug) is already used.";
  return map[code] ?? "Something went wrong. Nothing was changed.";
};

export const dmy = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  const sg = new Date(d.getTime() + 8 * 3600_000); // Singapore time
  return `${p(sg.getUTCDate())}-${p(sg.getUTCMonth() + 1)}-${sg.getUTCFullYear()} ${p(sg.getUTCHours())}:${p(sg.getUTCMinutes())}`;
};

export const mask = (s: string): string => (s.length <= 4 ? "••••" : `${"•".repeat(Math.max(0, s.length - 4))}${s.slice(-4)}`);

/** HMAC key for phone lookups. Required in production (set as a Worker secret); a fixed dev key elsewhere. */
export function phoneKey(env: { ENVIRONMENT: string; PHONE_HASH_KEY?: string | undefined }): string {
  if (env.PHONE_HASH_KEY) return env.PHONE_HASH_KEY;
  if (env.ENVIRONMENT === "production") throw new Error("PHONE_HASH_KEY missing");
  return "dev-only-phone-key";
}
