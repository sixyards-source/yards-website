#!/usr/bin/env node
/* global process, console */
/* Refuses launch while placeholder wording is left in the source. Empty owner settings and unpublished policies are listed by admin > Launch. Run by deploy-prod when LAUNCHED is "true". */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const MARKERS = [/to be confirmed/i, /owner to (confirm|decide|name|write)/i, /\bPlaceholder\b/, /\(to be supplied\)/i];
const SKIP = new Set(["design.astro"]);
const hits = [];
// Paths come only from the fixed source folders below and their children, never from user input.
/* eslint-disable security/detect-non-literal-fs-filename */
function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(astro|ts)$/.test(f) && !SKIP.has(f)) {
      readFileSync(p, "utf8").split("\n").forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line) || /placeholder=/.test(line)) return;
        if (MARKERS.some((m) => m.test(line))) hits.push(`${p}:${i + 1}: ${line.trim().slice(0, 100)}`);
      });
    }
  }
}
for (const d of ["apps/storefront/src/pages", "apps/storefront/src/layouts", "apps/storefront/src/components", "apps/admin/src/pages"]) walk(d);
const cfg = readFileSync("apps/storefront/wrangler.jsonc", "utf8");
if (!/"production": \{[^}]*"LAUNCHED": "true"/s.test(cfg) && process.argv[2] !== "--force") {
  console.log("LAUNCHED is false for production: nothing to check."); process.exit(0);
}
if (hits.length) { console.error(`Placeholder wording still present (${hits.length}):\n${hits.join("\n")}`); process.exit(1); }
console.log("Launch check passed.");
