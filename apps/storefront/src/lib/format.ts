import type { OrderStatus } from "@sy/shared";

/** DD-MM-YYYY in Singapore time. */
export function dmy(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "";
  const sg = new Date(Date.parse(iso) + 8 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  const d = `${p(sg.getUTCDate())}-${p(sg.getUTCMonth() + 1)}-${sg.getUTCFullYear()}`;
  return withTime ? `${d}, ${p(sg.getUTCHours())}:${p(sg.getUTCMinutes())}` : d;
}

export const ORDER_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment", paid: "Paid, being prepared", packed: "Packed", shipped: "On its way", delivered: "Delivered",
  completed: "Completed", cancelled: "Cancelled", expired: "Hold ended (not paid)", return_requested: "Return requested",
  return_approved: "Return approved", return_received: "Return received", refunded: "Refunded", return_declined: "Return declined",
};

export const ORDER_BADGE: Record<OrderStatus, string> = {
  pending_payment: "badge-reserved", paid: "badge-available", packed: "badge-available", shipped: "badge-available", delivered: "badge-available",
  completed: "badge-available", cancelled: "badge-sold", expired: "badge-sold", return_requested: "badge-reserved", return_approved: "badge-reserved",
  return_received: "badge-reserved", refunded: "badge-sold", return_declined: "badge-sold",
};

/** Fixed messages for ?ok= / ?error= keys. The URL never carries text that is reflected. */
export const MESSAGES: Record<string, string> = {
  signed_in: "You are signed in.", signed_out: "You are signed out.", linked: "Google is now linked to your account.", removed: "Passkey removed.",
  saved: "Saved.", added: "Passkey added.", deleted: "Your account has been deleted.", sent: "Thanks. We will reply on WhatsApp soon.",
  last_key: "You need at least one way to sign in. Add another passkey or link Google first.", google_unavailable: "Google sign-in is not set up yet. Use a passkey.",
  google_failed: "Google sign-in did not complete. Please try again.", google_in_use: "That Google account is already linked to another Six Yards account.",
  open_orders: "You have orders in progress. You can delete your account once they are complete.", too_many: "Too many tries. Please wait a few minutes.",
  not_found: "We could not find that order. Check the order number and phone number.", return_sent: "Return request sent. We will reply on WhatsApp.",
  review_sent: "Thank you. Your review will appear after a quick check.",
  subscribed: "Thank you. You are on the list.",
  recovered: "You are signed in. Add a new passkey below so you can sign in next time.",
  return_failed: "Your return request was not sent. Check the reason and photos, or message us on WhatsApp.",
};
export const message = (url: URL): { ok: string | null; error: string | null } => ({
  ok: MESSAGES[url.searchParams.get("ok") ?? ""] ?? null,
  error: MESSAGES[url.searchParams.get("error") ?? ""] ?? null,
});
