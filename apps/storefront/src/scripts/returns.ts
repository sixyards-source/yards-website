/** Return photos: re-encode in the browser to WebP (max 1600 px, ≤ 2 MB), which drops EXIF/GPS, then post with the form. */
import { toWebp } from "@sy/shared/browser";
for (const form of document.querySelectorAll<HTMLFormElement>("form[data-return-form]")) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = form.querySelector<HTMLElement>("[data-status]");
    const input = form.querySelector<HTMLInputElement>("[data-return-photos]");
    const fd = new FormData(form);
    try {
      const files = Array.from(input?.files ?? []).slice(0, 4);
      if (files.length && status) status.textContent = "Preparing photos…";
      for (const f of files) fd.append("photo", new File([await toWebp(f)], "photo.webp", { type: "image/webp" }));
      if (status) status.textContent = "Sending…";
      const res = await fetch(location.pathname, { method: "POST", body: fd, credentials: "same-origin" });
      location.href = res.redirected ? res.url : `${location.pathname}?error=return_failed`;
    } catch {
      if (status) status.textContent = "We could not prepare the photos. Send the request without photos and share them on WhatsApp.";
    }
  });
}
