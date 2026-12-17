/** Route guards and small form helpers for admin pages. */
import type { AstroGlobal } from "astro";
import { can, dmy as sharedDmy, readForm, STEP_UP, type Action } from "@sy/shared";

/** Staff reaching a page are already active (middleware); this checks the role's grants. */
export const allowed = (Astro: AstroGlobal, action: Action): boolean => can({ role: Astro.locals.staff.role, active: true }, action);

/** For API endpoints (no redirect possible): role grant plus a fresh step-up where the action needs one. */
export const permitted = (locals: App.Locals, action: Action): boolean =>
  can({ role: locals.staff.role, active: true }, action) && (!STEP_UP.has(action) || locals.steppedUp);

/** Returns a Response to send instead of the page when the staff member may not do `action`. */
export function guard(Astro: AstroGlobal, action: Action): Response | null {
  if (!allowed(Astro, action)) {
    return new Response("You do not have access to this page.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (STEP_UP.has(action) && !Astro.locals.steppedUp) {
    const next = `${Astro.url.pathname}${Astro.url.search}`;
    return Astro.redirect(`/stepup?${new URLSearchParams({ next })}`, 303);
  }
  return null;
}

export async function form(request: Request): Promise<Record<string, string>> {
  const fd = await readForm(request);
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** Fixed flash messages: the URL only carries a key, never text that gets reflected. */
const FLASH: Record<string, string> = {
  saved: "Saved.", created: "Created.", imported: "Import complete.", paid: "Payment confirmed. The pieces are now sold.",
  rejected: "Order cancelled and pieces released.", extended: "Hold extended.", status: "Status updated.", refunded: "Refund recorded.",
  held: "Piece held.", released: "Hold released.", photo: "Photo added.", removed: "Removed.", stepped: "Verified for 15 minutes.",
  reversed: "Order reversed. Pieces marked returned for inspection.", merged: "Customers merged.", published: "Published.", signedout: "Signed out.",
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
  if (code.includes("needs_review")) return "This piece came from Instagram. Check its details and press Save before publishing it.";
  if (code.includes("UNIQUE") && code.includes("sku")) return "That SKU already exists.";
  if (code.includes("UNIQUE") && code.includes("slug")) return "That web address (slug) is already used.";
  return map[code] ?? "Something went wrong. Nothing was changed.";
};

export const dmy = (iso: string | null | undefined): string => sharedDmy(iso, true, " ");

export const mask = (s: string): string => (s.length <= 4 ? "••••" : `${"•".repeat(Math.max(0, s.length - 4))}${s.slice(-4)}`);

