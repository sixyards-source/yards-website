/** Browser-only helpers (import from "@sy/shared/browser"; never from Worker code). */
const MAX_EDGE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;

/** Re-encodes an image to WebP (max 1600 px, at most 2 MB). The canvas drops EXIF/GPS metadata. */
export async function toWebp(file: File): Promise<Blob> {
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
