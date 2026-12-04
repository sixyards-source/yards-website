import { add, has, read, remove, toggle, type Item } from "./store.ts";

const $$ = <T extends Element>(sel: string, root: ParentNode = document): T[] => Array.from(root.querySelectorAll<T>(sel));

/* Drawers: native <dialog>, focus handled by the browser, Esc closes. */
for (const opener of $$<HTMLElement>("[data-open]")) {
  opener.addEventListener("click", () => {
    const dlg = document.getElementById(opener.dataset.open ?? "");
    if (dlg instanceof HTMLDialogElement) dlg.showModal();
  });
}
for (const dlg of $$<HTMLDialogElement>("dialog.drawer")) {
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); // backdrop click
  for (const btn of $$<HTMLElement>("[data-close]", dlg)) btn.addEventListener("click", () => dlg.close());
}

/* Toasts */
export function toast(message: string): void {
  const region = document.querySelector("[data-toasts]");
  if (!region) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), 3500);
}

/* Counts + bag drawer list */
function renderLists(): void {
  const bag = read("bag");
  const wish = read("wish");
  for (const el of $$<HTMLElement>('[data-count="bag"]')) el.textContent = bag.length ? String(bag.length) : "";
  for (const el of $$<HTMLElement>('[data-count="wish"]')) el.textContent = wish.length ? String(wish.length) : "";
  for (const btn of $$<HTMLButtonElement>("[data-wish]")) btn.setAttribute("aria-pressed", String(has("wish", btn.dataset.wish ?? "")));
  const list = document.querySelector<HTMLElement>("[data-bag-list]");
  if (list) {
    for (const old of $$(".line-item", list)) old.remove();
    const empty = list.querySelector<HTMLElement>(".empty-bag");
    if (empty) empty.hidden = bag.length > 0;
    for (const item of bag) list.append(lineItem(item));
  }
}

function lineItem(item: Item): HTMLElement {
  const row = document.createElement("div");
  row.className = "line-item";
  const ph = document.createElement("div");
  ph.className = "ph";
  ph.textContent = item.sku;
  const info = document.createElement("div");
  const h = document.createElement("h3");
  const a = document.createElement("a");
  a.href = `/saree/${encodeURIComponent(item.slug)}`;
  a.textContent = item.title;
  h.append(a);
  const p = document.createElement("p");
  p.className = "price";
  p.textContent = item.price;
  const rm = document.createElement("button");
  rm.type = "button";
  rm.className = "btn btn-ghost";
  rm.textContent = "Remove";
  rm.addEventListener("click", () => { remove("bag", item.slug); toast("Removed from your bag"); });
  info.append(h, p, rm);
  row.append(ph, info);
  return row;
}

function cardFor(it: Item): HTMLElement {
  const card = document.createElement("article");
  card.className = "card";
  const a = document.createElement("a");
  a.className = "card-link";
  a.href = `/saree/${encodeURIComponent(it.slug)}`;
  const ph = document.createElement("div");
  ph.className = "ph";
  ph.textContent = it.sku;
  const t = document.createElement("h3");
  t.className = "card-title";
  t.textContent = it.title;
  a.append(ph, t);
  const pr = document.createElement("p");
  pr.className = "price";
  pr.textContent = it.price;
  card.append(a, pr);
  return card;
}

function itemFrom(el: HTMLElement): Item | null {
  const { id, slug, title, price, sku } = el.dataset;
  return id && slug && title && price && sku ? { id, slug, title, price, sku } : null;
}

/* Wishlist hearts (cards carry only the slug; details come from the nearest card or page) */
for (const btn of $$<HTMLButtonElement>("[data-wish]")) {
  btn.addEventListener("click", () => {
    const host = btn.closest<HTMLElement>("[data-item]") ?? document.querySelector<HTMLElement>(`[data-item][data-slug="${CSS.escape(btn.dataset.wish ?? "")}"]`);
    const item = host ? itemFrom(host) : null;
    if (!item) return;
    toast(toggle("wish", item) ? "Saved to your wishlist" : "Removed from your wishlist");
  });
}

/* Add to bag / Buy now */
for (const btn of $$<HTMLButtonElement>("[data-add-bag]")) {
  btn.addEventListener("click", () => {
    const host = btn.closest<HTMLElement>("[data-item]");
    const item = host ? itemFrom(host) : null;
    if (!item) return;
    add("bag", item);
    if (btn.dataset.addBag === "buy") { location.href = `/checkout?buy=${encodeURIComponent(item.id)}`; return; }
    toast("Added to your bag");
    const dlg = document.getElementById("bag-drawer");
    if (dlg instanceof HTMLDialogElement) dlg.showModal();
  });
}

/* Recently viewed (device only) */
const viewed = document.querySelector<HTMLElement>("[data-item][data-viewed]");
if (viewed) {
  const item = itemFrom(viewed);
  if (item) add("recent", item);
}
const recentHost = document.querySelector<HTMLElement>("[data-recent]");
if (recentHost) {
  const current = viewed?.dataset.slug;
  const items = read("recent").filter((i) => i.slug !== current).slice(0, 4);
  if (items.length) {
    recentHost.hidden = false;
    const grid = recentHost.querySelector<HTMLElement>(".grid");
    grid?.replaceChildren(...items.map(cardFor));
  }
}

/* Wishlist page (device list) */
const wishHost = document.querySelector<HTMLElement>("[data-wishlist]");
if (wishHost) {
  const render = (): void => {
    const grid = wishHost.querySelector<HTMLElement>(".grid");
    const empty = wishHost.querySelector<HTMLElement>("[data-wish-empty]");
    const items = read("wish");
    if (!grid || !empty) return;
    grid.replaceChildren(...items.map(cardFor));
    empty.hidden = items.length > 0;
  };
  document.addEventListener("sy:lists", render);
  render();
}

/* Gallery: thumbnails scroll the main strip */
const strip = document.querySelector<HTMLElement>(".gallery-main");
if (strip) {
  const thumbs = $$<HTMLAnchorElement>(".gallery-thumbs a");
  thumbs.forEach((t, i) => t.addEventListener("click", (e) => {
    e.preventDefault();
    const target = strip.children[i];
    if (target instanceof HTMLElement) strip.scrollTo({ left: target.offsetLeft - strip.offsetLeft, behavior: "smooth" });
    thumbs.forEach((x, j) => x.setAttribute("aria-current", String(i === j)));
  }));
}

/* Copy buttons */
for (const btn of $$<HTMLButtonElement>("[data-copy]")) {
  btn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(btn.dataset.copy ?? ""); toast("Copied"); }
    catch { toast("Copy failed. Select the text and copy it."); }
  });
}

/* Share: native share sheet, else copy link */
for (const btn of $$<HTMLButtonElement>("[data-share]")) {
  btn.addEventListener("click", async () => {
    const url = location.href.split("#")[0] ?? location.href;
    try {
      if (navigator.share) await navigator.share({ title: document.title, url });
      else { await navigator.clipboard.writeText(url); toast("Link copied"); }
    } catch { /* user cancelled */ }
  });
}

/* Countdown (hold timer) */
for (const el of $$<HTMLElement>("[data-countdown]")) {
  const end = Date.parse(el.dataset.countdown ?? "");
  if (Number.isNaN(end)) continue;
  const tick = (): void => {
    const left = Math.max(0, end - Date.now());
    const h = Math.floor(left / 3_600_000);
    const m = Math.floor((left % 3_600_000) / 60_000);
    const s = Math.floor((left % 60_000) / 1000);
    el.textContent = `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    if (left > 0) setTimeout(tick, 1000);
  };
  tick();
}

/* Filter selects that submit on change (sort) */
for (const sel of $$<HTMLSelectElement>("select[data-autosubmit]")) {
  sel.addEventListener("change", () => sel.form?.requestSubmit());
}

document.addEventListener("sy:lists", renderLists);
window.addEventListener("storage", renderLists);
renderLists();
