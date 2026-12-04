import { cents, type Cents } from "./money.ts";

/** Internal handling cost added to cost price before margin (S$10). */
export const LANDED_COST_ADD: Cents = cents(1000);
/** Minimum markup on landed cost. */
export const FLOOR_MULTIPLIER_PERCENT = 125;

/** Landed cost = cost + S$10. Internal only, never public. */
export function landedCost(cost: Cents): Cents {
  return cents(cost + LANDED_COST_ADD);
}

/** Floor price = (cost + S$10) x 1.25, rounded up to the cent. Internal only, never public. */
export function floorPrice(cost: Cents): Cents {
  return cents(Math.ceil((landedCost(cost) * FLOOR_MULTIPLIER_PERCENT) / 100));
}

/** Largest discount (in cents) that keeps the price at or above the floor. 0 if already below. */
export function lowestSafeDiscount(price: Cents, cost: Cents): Cents {
  return cents(Math.max(0, price - floorPrice(cost)));
}
