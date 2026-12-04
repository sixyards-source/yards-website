#!/usr/bin/env node
/* global process, URL, fetch, performance, console */
// Read-only load check against free-tier limits. Usage: node scripts/load.mjs http://localhost:8791 [requests=500] [concurrency=10]
// Only GETs public pages. Refuses production. Free-tier budget: 100k Worker requests/day, D1 5M row reads/day, 10 ms CPU/request.
const [base = "http://localhost:8791", total = "500", conc = "10"] = process.argv.slice(2);
if (/sixyards\.store$/.test(new URL(base).hostname) && !new URL(base).hostname.startsWith("staging.")) {
  console.error("Refusing to load-test production."); process.exit(1);
}
const paths = ["/", "/shop", "/shop?sort=newest", "/shop?type=Banarasi", "/saree/demo-1", "/saree/demo-2", "/faq", "/sitemap.xml"];
const times = []; let errors = 0; let i = 0;
async function worker() {
  while (i < Number(total)) {
    const p = paths[i++ % paths.length];
    const t = performance.now();
    try { const r = await fetch(base + p); await r.arrayBuffer(); if (r.status >= 500) errors++; } catch { errors++; }
    times.push(performance.now() - t);
  }
}
const start = performance.now();
await Promise.all(Array.from({ length: Number(conc) }, worker));
times.sort((a, b) => a - b);
const q = (x) => times[Math.min(times.length - 1, Math.floor(times.length * x))].toFixed(0);
console.log(JSON.stringify({ requests: times.length, errors, seconds: ((performance.now() - start) / 1000).toFixed(1), p50ms: q(0.5), p95ms: q(0.95), p99ms: q(0.99) }));
console.log("Check CPU time per request and D1 rows read in the Cloudflare dashboard (Workers > Metrics, D1 > Metrics) after a staging run.");
