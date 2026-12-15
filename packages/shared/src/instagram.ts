/**
 * Reads Instagram's "Export your information" JSON (posts and reels) and turns each post into an import candidate.
 * Pure functions: no network, no DOM. The admin page feeds them the JSON files the owner picked.
 */

export interface IgMedia { uri: string; kind: "image" | "video" }
export interface IgPost { key: string; takenAt: string; caption: string; media: IgMedia[]; reel: boolean }
export interface IgHints { title: string; priceCents: number | null; sku: string | null; type: string | null; fabric: string | null; weave: string | null; bodyColour: string | null; occasion: string | null }

/** Export file names that hold posts or reels (older exports used IGTV for long videos). */
export const IG_FILE_RE = /(^|\/)(posts_\d+|reels|igtv_videos)\.json$/;
const IMAGE_RE = /\.(jpe?g|png|webp|heic|heif)$/i;
const VIDEO_RE = /\.(mp4|mov)$/i;

/** Instagram writes UTF-8 bytes as \u00XX characters. Decode them back when the text is valid UTF-8 that way. */
export function fixMojibake(s: string): string {
  if (!s || [...s].some((c) => c.charCodeAt(0) > 255)) return s;
  if (![...s].some((c) => c.charCodeAt(0) >= 0x80)) return s;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The list of post entries in one export file: a top-level array, or the first array of entries that carry `media`. */
function entries(json: unknown): Raw[] {
  if (Array.isArray(json)) return json.filter(isObj);
  if (isObj(json)) {
    for (const v of Object.values(json)) if (Array.isArray(v) && v.some((e) => isObj(e) && Array.isArray(e.media))) return v.filter(isObj);
  }
  return [];
}

/** One post per entry. Media without a usable photo or video file is dropped; entries with no media are skipped. */
export function parseExportFile(path: string, json: unknown): IgPost[] {
  const reel = /(^|\/)(reels|igtv_videos)\.json$/.test(path);
  const out: IgPost[] = [];
  for (const e of entries(json)) {
    const list = Array.isArray(e.media) ? e.media.filter(isObj) : [];
    const media: IgMedia[] = [];
    for (const m of list) {
      const uri = str(m.uri).replace(/^\/+/, "");
      if (!uri || uri.includes("..") || uri.length > 300) continue;
      if (IMAGE_RE.test(uri)) media.push({ uri, kind: "image" });
      else if (VIDEO_RE.test(uri)) media.push({ uri, kind: "video" });
    }
    const head = media[0];
    if (!head) continue;
    const first = list[0] ?? {};
    const ts = num(e.creation_timestamp) || num(first.creation_timestamp);
    const caption = fixMojibake(str(e.title) || str(first.title)).slice(0, 2200);
    const takenAt = ts ? new Date(ts * 1000).toISOString() : "";
    out.push({ key: `${ts}:${head.uri}`.slice(0, 300), takenAt, caption, media, reel });
  }
  return out;
}

/** All posts from all export files, newest first, without duplicates (the same post can appear in two files). */
export function parseExport(files: { path: string; json: unknown }[]): IgPost[] {
  const seen = new Map<string, IgPost>();
  for (const f of files) for (const p of parseExportFile(f.path, f.json)) if (!seen.has(p.key)) seen.set(p.key, p);
  return [...seen.values()].sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}

const LETTER = /\p{L}/u;
/** Position of `word` in `text` as a whole word (case-insensitive), or -1. */
function wordAt(text: string, word: string): number {
  const hay = text.toLowerCase();
  const needle = word.toLowerCase();
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const before = i > 0 ? hay.charAt(i - 1) : "";
    const after = hay.charAt(i + needle.length);
    if (!LETTER.test(before) && !LETTER.test(after)) return i;
  }
  return -1;
}
function findValue(text: string, values: readonly string[]): string | null {
  const hits = values
    .filter((v) => v.trim().length > 1)
    .map((v) => ({ v, i: wordAt(text, v) }))
    .filter((h) => h.i >= 0)
    .sort((a, b) => a.i - b.i || b.v.length - a.v.length);
  return hits[0]?.v ?? null;
}

/** "98", "98.50", "1,250.00" → cents. Rejects malformed groups like "12,5". */
function parsePrice(text: string): number | null {
  for (const mark of text.matchAll(/S\$|SGD|\$/gi)) {
    const rest = text.slice((mark.index ?? 0) + mark[0].length).trimStart();
    const digits = /^[\d,]{1,9}/.exec(rest)?.[0];
    if (!digits) continue;
    const after = rest.slice(digits.length);
    const dec = /^\.\d{2}/.exec(after)?.[0] ?? "";
    const whole = digits.replace(/,+$/, "");
    const parts = whole.split(",");
    const ok = parts.length === 1 ? /^\d{1,6}$/.test(whole) : /^\d{1,3}$/.test(parts[0] ?? "") && parts.slice(1).every((g) => /^\d{3}$/.test(g));
    if (!ok || /^\d/.test(after.slice(dec.length))) return null;
    return Math.round(Number(`${parts.join("")}${dec}`) * 100);
  }
  return null;
}

/** Best guesses from a caption. Everything is a suggestion: the owner confirms each field before the piece can be published. */
export function captionHints(caption: string, attrs: Partial<Record<"type" | "fabric" | "weave" | "colour" | "occasion", readonly string[]>> = {}): IgHints {
  const text = caption.replace(/\s+/g, " ").trim();
  const firstLine = (caption.split(/\r?\n/).find((l) => l.trim()) ?? "").trim();
  const title = firstLine
    .split(/\s[—–-]\s|[.!?](?:\s|$)/)[0] ?? ""
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#@][\p{L}\p{N}_.]+/gu, "")
    .replace(/[^\p{L}\p{N}\s&'(),/-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const priceCents = parsePrice(text);
  const sku = text.match(/\bSY-[A-Z0-9-]{1,17}\b/i)?.[0].toUpperCase() ?? null;
  return {
    title,
    priceCents: priceCents !== null && priceCents >= 100 && priceCents <= 10_000_000 ? priceCents : null,
    sku,
    type: findValue(text, attrs.type ?? []),
    fabric: findValue(text, attrs.fabric ?? []),
    weave: findValue(text, attrs.weave ?? []),
    bodyColour: findValue(text, attrs.colour ?? []),
    occasion: findValue(text, attrs.occasion ?? []),
  };
}
