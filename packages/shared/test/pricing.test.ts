import { describe, expect, it } from "vitest";
import { cents } from "../src/money.ts";
import { floorPrice, landedCost, lowestSafeDiscount } from "../src/pricing.ts";

describe("pricing", () => {
  it("floor = (cost + 10) x 1.25", () => {
    expect(landedCost(cents(5000))).toBe(6000);
    expect(floorPrice(cents(5000))).toBe(7500);
    expect(floorPrice(cents(1))).toBe(1252); // 1001 * 1.25 = 1251.25 -> up
  });
  it("safe discount", () => {
    expect(lowestSafeDiscount(cents(9800), cents(5000))).toBe(2300);
    expect(lowestSafeDiscount(cents(7000), cents(5000))).toBe(0);
  });
});
