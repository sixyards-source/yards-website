/** Minimal WebP validation: RIFF/WEBP container, dimensions, and no EXIF/XMP metadata chunks (privacy: no GPS). */
export interface WebpInfo { width: number; height: number }

export function inspectWebp(buf: Uint8Array): WebpInfo | null {
  if (buf.length < 30) return null;
  const s = (o: number, n: number) => String.fromCharCode(...buf.subarray(o, o + n));
  if (s(0, 4) !== "RIFF" || s(8, 4) !== "WEBP") return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let info: WebpInfo | null = null;
  for (let off = 12; off + 8 <= buf.length;) {
    const tag = s(off, 4);
    const size = dv.getUint32(off + 4, true);
    const body = off + 8;
    if (tag === "EXIF" || tag === "XMP ") return null;
    if (tag === "VP8X" && size >= 10) {
      info = { width: 1 + (dv.getUint32(body + 4, true) & 0xffffff), height: 1 + (dv.getUint32(body + 7, true) & 0xffffff) };
    } else if (tag === "VP8 " && size >= 10 && !info) {
      info = { width: dv.getUint16(body + 6, true) & 0x3fff, height: dv.getUint16(body + 8, true) & 0x3fff };
    } else if (tag === "VP8L" && size >= 5 && !info) {
      const b = dv.getUint32(body + 1, true);
      info = { width: (b & 0x3fff) + 1, height: ((b >>> 14) & 0x3fff) + 1 };
    }
    off = body + size + (size & 1);
  }
  return info && info.width > 0 && info.height > 0 && info.width <= 4000 && info.height <= 4000 ? info : null;
}
