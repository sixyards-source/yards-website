import { describe, expect, it } from "vitest";
import { addCents, cents, formatSGD, parseSGD } from "../src/money.ts";

describe("money", () => {
  it("rejects floats, negatives and unsafe ints", () => {
    expect(() => cents(1.5)).toThrow();
    expect(() => cents(-1)).toThrow();
    expect(() => cents(Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });
  it("formats S$", () => {
    expect(formatSGD(cents(9800))).toBe("S$98.00");
    expect(formatSGD(cents(5))).toBe("S$0.05");
    expect(formatSGD(cents(123456789))).toBe("S$1,234,567.89");
  });
  it("parses S$ strictly", () => {
    expect(parseSGD("98")).toBe(9800);
    expect(parseSGD("S$98.5")).toBe(9850);
    expect(parseSGD("1,098.00")).toBe(109800);
    for (const bad of ["", "abc", "1.234", "-5", "1e3", "98.", " $"]) expect(() => parseSGD(bad)).toThrow();
  });
  it("adds", () => expect(addCents(cents(100), cents(250))).toBe(350));
});
