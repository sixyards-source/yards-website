/** Owner-editable settings with typed defaults. Unknown keys are rejected. */
import type { Db } from "./db.ts";

export const SETTING_DEFAULTS = {
  hold_minutes: 120,
  shipping_cents: 0,
  self_collect: false,
  returns_window_days: 7,
  retention_order_years: 5,
  retention_inactive_years: 2,
  paynow_merchant_name: "SIX YARDS",
  whatsapp: "+6565564354",
  instagram: "six.yard.stories",
  /** Storefront look; one of THEMES. Owner picked C (Warm) on 16-12-2026. */
  theme: "warm",
  address: "",
  hours: "",
  /** Owner-supplied wording. Empty = not set yet; the launch checklist (admin > Launch) lists what is still empty. */
  business_details: "",
  delivery_promise: "",
  dpo_contact: "",
  story_text: "",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

/** Storefront themes (colours and fonts in apps/storefront/src/styles/tokens.css). */
export const THEMES = { heritage: "A · Heritage", gallery: "B · Gallery", warm: "C · Warm" } as const;
export type Theme = keyof typeof THEMES;
export const isTheme = (v: string): v is Theme => Object.hasOwn(THEMES, v);
export type Settings = { -readonly [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] extends boolean ? boolean : (typeof SETTING_DEFAULTS)[K] extends number ? number : string };

const isKey = (k: string): k is SettingKey => Object.hasOwn(SETTING_DEFAULTS, k);

function decode(key: SettingKey, raw: string): Settings[SettingKey] {
  const def = SETTING_DEFAULTS[key];
  if (typeof def === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : def;
  }
  if (typeof def === "boolean") return raw === "true";
  return raw;
}

export async function getSettings(db: Db): Promise<Settings> {
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  const r = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  for (const row of r.results) if (isKey(row.key)) out[row.key] = decode(row.key, row.value);
  return out as Settings;
}

export async function setSetting(db: Db, key: string, value: string | number | boolean): Promise<void> {
  if (!isKey(key)) throw new Error("unknown_setting");
  if (typeof SETTING_DEFAULTS[key] !== typeof value) throw new Error("bad_setting_type");
  await db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = excluded.updated_at")
    .bind(key, String(value)).run();
}

/** Operational flags written by the cron (not owner settings): last run time and whether owner alerts can be sent. */
export async function recordCron(db: Db, alertsOn: boolean, now = new Date()): Promise<void> {
  const at = now.toISOString();
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('last_cron_run', ?1, ?1) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?1").bind(at),
    db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('alerts_on', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2").bind(alertsOn ? "1" : "0", at),
  ]);
}

export async function cronStatus(db: Db, now = new Date()): Promise<{ running: boolean; alertsOn: boolean; lastRun: string | null }> {
  const rows = (await db.prepare("SELECT key, value FROM settings WHERE key IN ('last_cron_run','alerts_on')").all<{ key: string; value: string }>()).results;
  const get = (k: string) => rows.find((r) => r.key === k)?.value ?? null;
  const last = get("last_cron_run");
  return { running: !!last && now.getTime() - Date.parse(last) < 15 * 60_000, alertsOn: get("alerts_on") === "1", lastRun: last };
}

export interface ReadinessItem { key: string; label: string; ok: boolean; where: string }

/** What must be filled in before LAUNCHED=true. Owner-only wording and published policies. */
export async function launchReadiness(db: Db): Promise<ReadinessItem[]> {
  const s = await getSettings(db);
  const published = new Set((await db.prepare("SELECT DISTINCT slug FROM policy_versions").all<{ slug: string }>()).results.map((r) => r.slug));
  const set = (v: string) => v.trim().length > 0;
  return [
    { key: "business_details", label: "Business name, UEN and GST line for invoices (D1)", ok: set(s.business_details), where: "/settings" },
    { key: "delivery_promise", label: "Delivery promise sentence (D6)", ok: set(s.delivery_promise), where: "/settings" },
    { key: "dpo_contact", label: "Data Protection Officer name and contact (D7)", ok: set(s.dpo_contact), where: "/settings" },
    { key: "story_text", label: "Our story text for the home page", ok: set(s.story_text), where: "/settings" },
    { key: "policy_shipping", label: "Shipping and returns policy published (D5, D6)", ok: published.has("shipping-returns"), where: "/content" },
    { key: "policy_privacy", label: "Privacy policy published", ok: published.has("privacy"), where: "/content" },
    { key: "policy_terms", label: "Terms of sale published", ok: published.has("terms"), where: "/content" },
  ];
}

/** Home page wording the owner can edit in admin > Content. An empty value falls back to the default text. */
export const HOME_TEXT_DEFAULTS = {
  home_eyebrow: "Just in",
  home_heading: "Handcrafted sarees, one of each.",
  home_intro: "Every piece is chosen by hand and photographed as it is. When it is gone, it is gone. Free shipping across Singapore.",
  home_cta_primary: "See new arrivals",
  home_cta_secondary: "How ordering works",
  home_types_title: "Shop by type",
  home_new_title: "New arrivals",
  home_occasion_title: "Shop by occasion",
  home_how_title: "How it works",
  home_step1_title: "Browse",
  home_step1_text: "Real photos of each piece, with fabric, weave and size.",
  home_step2_title: "Reserve",
  home_step2_text: "Reserving holds the saree for you while you pay. No one else can buy it.",
  home_step3_title: "Pay by PayNow",
  home_step3_text: "Scan the QR with your banking app. We confirm your payment by hand.",
  home_step4_title: "Delivered free",
  home_step4_text: "Packed with care and shipped free anywhere in Singapore.",
} as const;
export type HomeTextKey = keyof typeof HOME_TEXT_DEFAULTS;
export type HomeText = Record<HomeTextKey, string>;
export const HOME_TEXT_MAX = 200;
const isHomeKey = (k: string): k is HomeTextKey => Object.hasOwn(HOME_TEXT_DEFAULTS, k);

export async function getHomeText(db: Db): Promise<HomeText> {
  const out: Record<string, string> = { ...HOME_TEXT_DEFAULTS };
  const r = await db.prepare("SELECT key, value FROM settings WHERE key LIKE 'home\\_%' ESCAPE '\\'").all<{ key: string; value: string }>();
  for (const row of r.results) if (isHomeKey(row.key) && row.value.trim()) out[row.key] = row.value;
  return out as HomeText;
}

/** Saves every field; a blank field resets to the default. Throws "bad_home_text" on markup or over-long text. */
export async function setHomeText(db: Db, values: Partial<Record<string, string>>): Promise<void> {
  const rows = (Object.keys(HOME_TEXT_DEFAULTS) as HomeTextKey[]).map((k) => {
    const v = (values[k] ?? "").trim();
    if (v.length > HOME_TEXT_MAX || /[<>]/.test(v)) throw new Error("bad_home_text");
    return db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = excluded.updated_at").bind(k, v);
  });
  await db.batch(rows);
}
