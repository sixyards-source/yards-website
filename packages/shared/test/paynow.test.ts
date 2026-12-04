import { describe, expect, it } from "vitest";
import { cents } from "../src/money.ts";
import { buildPayNowPayload, crc16, parseEmv } from "../src/paynow.ts";
import { paymentReference, randomId } from "../src/ids.ts";

describe("paynow", () => {
  it("crc16 matches the CCITT-FALSE check value", () => expect(crc16("123456789")).toBe("29B1"));

  const base = {
    proxy: { type: "mobile", value: "+6591234567" },
    merchantName: "Six Yards",
    amount: cents(9800),
    reference: "SY12345ABCD",
  } as const;

  it("builds a payload with exact amount, reference and valid CRC", () => {
    const p = buildPayNowPayload(base);
    const f = parseEmv(p);
    expect(f.get("54")).toBe("98.00");
    expect(f.get("53")).toBe("702");
    expect(parseEmv(f.get("62") ?? "").get("01")).toBe("SY12345ABCD");
    const acct = parseEmv(f.get("26") ?? "");
    expect(acct.get("00")).toBe("SG.PAYNOW");
    expect(acct.get("03")).toBe("0");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });

  it("rejects tampered or unsafe input", () => {
    expect(() => buildPayNowPayload({ ...base, amount: cents(0) })).toThrow();
    expect(() => buildPayNowPayload({ ...base, reference: "bad ref<script>" })).toThrow();
    expect(() => buildPayNowPayload({ ...base, merchantName: "x".repeat(30) })).toThrow();
    expect(() => buildPayNowPayload({ ...base, proxy: { type: "mobile", value: "12345" } })).toThrow();
  });

  it("ids are random and well-formed", () => {
    const a = randomId(); const b = randomId();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(paymentReference()).toMatch(/^SY[0-9A-Z]{10}$/);
  });
});

import { qrPath } from "../src/qr.ts";
describe("qrPath", () => {
  it("draws a QR with a quiet zone", () => {
    const q = qrPath("hello");
    expect(q.size).toBe(29); // version 1 (21) + 8
    expect(q.d.startsWith("M")).toBe(true);
  });
});
