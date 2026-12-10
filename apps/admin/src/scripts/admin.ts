/** Admin client script: confirm prompts and browser-side photo resize (WebP, metadata stripped). */
import { toWebp } from "@sy/shared/browser";
for (const el of document.querySelectorAll<HTMLElement>("[data-confirm]")) {
  el.addEventListener("click", (e) => {
    if (!confirm(el.dataset.confirm ?? "Are you sure?")) e.preventDefault();
  });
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
