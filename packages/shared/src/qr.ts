/** QR code as an SVG path (one 1x1 square per dark module). Rendered as an attribute, never as raw HTML. */
import qrcode from "qrcode-generator";

export interface QrPath { size: number; d: string }

export function qrPath(text: string, level: "L" | "M" | "Q" | "H" = "M"): QrPath {
  const qr = qrcode(0, level);
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return { size: n + 8, d }; // 4-module quiet zone
}
