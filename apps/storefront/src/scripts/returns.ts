/** Return photos: re-encode in the browser to WebP (max 1600 px, ≤ 2 MB), which drops EXIF/GPS, then post with the form. */
const MAX_EDGE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;

async function toWebp(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.85, 0.75, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", q));
    if (blob && blob.type === "image/webp" && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too big");
}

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
