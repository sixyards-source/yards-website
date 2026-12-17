/** Admin client script: confirm prompts and browser-side photo resize (WebP, metadata stripped). */
import { toWebp } from "@sy/shared/browser";
for (const el of document.querySelectorAll<HTMLElement>("[data-confirm]")) {
  el.addEventListener("click", (e) => {
    if (!confirm(el.dataset.confirm ?? "Are you sure?")) e.preventDefault();
  });
}

/* Phone tables: each cell gets its column name, shown as a label when rows stack into cards. */
for (const table of document.querySelectorAll<HTMLTableElement>(".table-wrap table")) {
  const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
  for (const tr of table.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => td.setAttribute("data-label", heads[i] ?? ""));
}

/* Keep the current section visible in the sideways-scrolling phone nav. */
document.querySelector<HTMLElement>('nav.side a[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });

/* Bulk select: "All on this page", a live count, and no action without a selection. */
for (const form of document.querySelectorAll<HTMLFormElement>("form[data-bulk]")) {
  const picks = [...form.querySelectorAll<HTMLInputElement>("input[data-pick]")];
  const all = form.querySelector<HTMLInputElement>("input[data-pick-all]");
  const out = form.querySelector<HTMLElement>("[data-picked]");
  const bar = form.querySelector<HTMLElement>("[data-bulkbar]");
  const barN = form.querySelector<HTMLElement>("[data-picked-n]");
  const sync = (): void => {
    const n = picks.filter((p) => p.checked).length;
    if (out) out.textContent = `${n} selected`;
    if (barN) barN.textContent = String(n);
    if (bar) bar.hidden = n === 0;
    if (all) { all.checked = n > 0 && n === picks.length; all.indeterminate = n > 0 && n < picks.length; }
    for (const b of form.querySelectorAll<HTMLButtonElement>('button[name="bulk"]')) b.disabled = n === 0;
  };
  all?.addEventListener("change", () => { for (const p of picks) p.checked = all.checked; sync(); });
  for (const p of picks) p.addEventListener("change", sync);
  /* Editing a quick-edit field ticks its row, so a change is never left out of the save. */
  for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".quick input, .quick select")) {
    const tick = (): void => {
      const box = field.closest(".inv-item")?.querySelector<HTMLInputElement>("input[data-pick]");
      if (box && !box.checked) { box.checked = true; sync(); }
    };
    field.addEventListener("input", tick);
    field.addEventListener("change", tick);
  }
  sync();
}

for (const formEl of document.querySelectorAll<HTMLFormElement>("form[data-photo-upload]")) {
  formEl.addEventListener("submit", async (e) => {
    const input = formEl.querySelector<HTMLInputElement>('input[type="file"]');
    const file = input?.files?.[0];
    const status = formEl.querySelector<HTMLElement>("[data-status]");
    if (!file || !input) return;
    e.preventDefault();
    if (status) status.textContent = "Resizing…";
    try {
      const webp = await toWebp(file);
      const fd = new FormData(formEl);
      fd.set("photo", new File([webp], "photo.webp", { type: "image/webp" }));
      if (status) status.textContent = "Uploading…";
      const res = await fetch(formEl.action, { method: "POST", body: fd, redirect: "follow" });
      location.href = res.url;
    } catch {
      if (status) status.textContent = "Could not process this photo. Try a JPEG or PNG under 20 MB.";
    }
  });
}
