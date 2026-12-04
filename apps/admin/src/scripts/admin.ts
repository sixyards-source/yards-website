/** Admin client script: confirm prompts and browser-side photo resize (WebP, metadata stripped). */
for (const el of document.querySelectorAll<HTMLElement>("[data-confirm]")) {
  el.addEventListener("click", (e) => {
    if (!confirm(el.dataset.confirm ?? "Are you sure?")) e.preventDefault();
  });
}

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
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too big");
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
