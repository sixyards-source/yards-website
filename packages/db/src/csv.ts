/** CSV import for inventory: dry run first, then commit. RFC 4180 quoting; formula-leading cells are rejected. */
import { sareeInput, fieldErrors, type SareeInput } from "@sy/shared";
import type { Db } from "./db.ts";
import { createSaree } from "./inventory.ts";

export const CSV_COLUMNS = ["sku", "title", "type", "fabric", "bodyColour", "priceSGD", "story", "weave", "origin",
  "borderColour", "design", "occasion", "zari", "blouse", "lengthCm", "weightG", "location"] as const;
export const CSV_MAX_ROWS = 500;

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export interface CsvRowResult { line: number; sku: string; ok: boolean; errors: Record<string, string>; input?: SareeInput }

export async function dryRunCsv(db: Db, text: string): Promise<CsvRowResult[]> {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  const header = rows.shift()?.map((h) => h.trim()) ?? [];
  const missing = ["sku", "title", "type", "fabric", "bodyColour", "priceSGD"].filter((c) => !header.includes(c));
  if (missing.length) return [{ line: 1, sku: "", ok: false, errors: { header: `Missing columns: ${missing.join(", ")}` } }];
  const unknown = header.filter((h) => !(CSV_COLUMNS as readonly string[]).includes(h));
  if (unknown.length) return [{ line: 1, sku: "", ok: false, errors: { header: `Unknown columns: ${unknown.join(", ")}` } }];
  if (rows.length > CSV_MAX_ROWS) return [{ line: 1, sku: "", ok: false, errors: { file: `At most ${CSV_MAX_ROWS} rows per import` } }];

  const existing = new Set((await db.prepare("SELECT sku FROM sarees").all<{ sku: string }>()).results.map((r) => r.sku));
  const seen = new Set<string>();
  return rows.map((cells, i) => {
    const rec: Record<string, string> = {};
    header.forEach((h, j) => { rec[h] = (cells[j] ?? "").trim(); });
    const line = i + 2;
    const sku = (rec.sku ?? "").toUpperCase();
    if (Object.values(rec).some((v) => /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v))) {
      return { line, sku, ok: false, errors: { _: "Cells must not start with = + - @ (spreadsheet formulas)" } };
    }
    const price = Number((rec.priceSGD ?? "").replace(/^S?\$/, ""));
    const { priceSGD: _p, lengthCm, weightG, ...rest } = rec;
    const parsed = sareeInput.safeParse({
      ...rest,
      priceCents: Number.isFinite(price) ? Math.round(price * 100) : NaN,
      ...(lengthCm ? { lengthCm } : {}),
      ...(weightG ? { weightG } : {}),
    });
    if (!parsed.success) return { line, sku, ok: false, errors: fieldErrors(parsed.error) };
    if (existing.has(parsed.data.sku)) return { line, sku, ok: false, errors: { sku: "Already exists" } };
    if (seen.has(parsed.data.sku)) return { line, sku, ok: false, errors: { sku: "Duplicate in file" } };
    seen.add(parsed.data.sku);
    return { line, sku: parsed.data.sku, ok: true, errors: {}, input: parsed.data };
  });
}

/** Imports only if every row is valid. New pieces start as drafts. */
export async function commitCsv(db: Db, actor: string, text: string): Promise<{ created: number } | { errors: CsvRowResult[] }> {
  const results = await dryRunCsv(db, text);
  const bad = results.filter((r) => !r.ok);
  if (bad.length) return { errors: bad };
  for (const r of results) if (r.input) await createSaree(db, actor, r.input);
  return { created: results.length };
}
