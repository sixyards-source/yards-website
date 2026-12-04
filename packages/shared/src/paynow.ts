/**
 * PayNow QR payload (EMVCo merchant-presented QR, SGQR PayNow profile).
 * Built on the server from config + the server-computed amount. The browser never supplies the amount.
 */
import type { Cents } from "./money.ts";

export type PayNowProxy =
  | { readonly type: "mobile"; readonly value: string } // +65XXXXXXXX
  | { readonly type: "uen"; readonly value: string };

export interface PayNowRequest {
  readonly proxy: PayNowProxy;
  readonly merchantName: string;
  readonly amount: Cents;
  readonly reference: string;
  /** YYYYMMDD in SGT; optional. */
  readonly expiry?: string;
}

function tlv(id: string, value: string): string {
  if (value.length > 99) throw new RangeError(`EMV field ${id} too long`);
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as required by EMV QR. */
export function crc16(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const SAFE_TEXT = /^[A-Za-z0-9 .\-&']{1,25}$/;
const SAFE_REF = /^[A-Z0-9]{4,25}$/;

export function buildPayNowPayload(req: PayNowRequest): string {
  if (req.proxy.type === "mobile" && !/^\+65[89]\d{7}$/.test(req.proxy.value)) {
    throw new RangeError("Invalid PayNow mobile number");
  }
  if (req.proxy.type === "uen" && !/^[0-9A-Z]{9,10}$/.test(req.proxy.value)) {
    throw new RangeError("Invalid UEN");
  }
  if (!SAFE_TEXT.test(req.merchantName)) throw new RangeError("Invalid merchant name");
  if (!SAFE_REF.test(req.reference)) throw new RangeError("Invalid reference");
  if (req.amount <= 0) throw new RangeError("Amount must be positive");
  if (req.expiry !== undefined && !/^\d{8}$/.test(req.expiry)) throw new RangeError("Invalid expiry");

  const amount = `${Math.floor(req.amount / 100)}.${String(req.amount % 100).padStart(2, "0")}`;
  const merchantAccount =
    tlv("00", "SG.PAYNOW") +
    tlv("01", req.proxy.type === "mobile" ? "0" : "2") +
    tlv("02", req.proxy.value) +
    tlv("03", "0") + // amount not editable
    (req.expiry ? tlv("04", req.expiry) : "");

  const body =
    tlv("00", "01") +
    tlv("01", "12") + // dynamic QR
    tlv("26", merchantAccount) +
    tlv("52", "0000") +
    tlv("53", "702") + // SGD
    tlv("54", amount) +
    tlv("58", "SG") +
    tlv("59", req.merchantName) +
    tlv("60", "Singapore") +
    tlv("62", tlv("01", req.reference));

  const withCrcId = `${body}6304`;
  return withCrcId + crc16(withCrcId);
}

/** Parse a payload back into fields (used by tests and by the local static-QR decoder). */
export function parseEmv(payload: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < payload.length) {
    const id = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    if (!Number.isInteger(len)) throw new RangeError("Malformed EMV payload");
    out.set(id, payload.slice(i + 4, i + 4 + len));
    i += 4 + len;
  }
  return out;
}
