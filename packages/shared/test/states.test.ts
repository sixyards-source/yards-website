import { describe, expect, it } from "vitest";
import {
  ORDER_STATUSES, ORDER_TRANSITIONS, SAREE_STATUSES, SAREE_TRANSITIONS, RESERVATION_TRANSITIONS,
  assertTransition, canTransition, isReservable, IllegalTransitionError,
} from "../src/states.ts";

describe("state machines", () => {
  it("every target is a known status", () => {
    for (const s of SAREE_STATUSES) for (const t of SAREE_TRANSITIONS[s]) expect(SAREE_STATUSES).toContain(t);
    for (const s of ORDER_STATUSES) for (const t of ORDER_TRANSITIONS[s]) expect(ORDER_STATUSES).toContain(t);
  });
  it("illegal transitions throw", () => {
    expect(() => assertTransition("order", ORDER_TRANSITIONS, "pending_payment", "shipped")).toThrow(IllegalTransitionError);
    expect(() => assertTransition("saree", SAREE_TRANSITIONS, "sold", "available")).toThrow();
    expect(() => assertTransition("reservation", RESERVATION_TRANSITIONS, "expired", "active")).toThrow();
  });
  it("legal transitions pass", () => {
    expect(canTransition(ORDER_TRANSITIONS, "paid", "packed")).toBe(true);
    expect(canTransition(SAREE_TRANSITIONS, "reserved", "sold")).toBe(true);
  });
  it("terminal states have no exits", () => {
    for (const s of ["completed", "refunded", "cancelled", "expired", "return_declined"] as const) {
      expect(ORDER_TRANSITIONS[s]).toEqual([]);
    }
  });
  it("only available SG pieces are reservable", () => {
    expect(isReservable("available", "SG")).toBe(true);
    expect(isReservable("available", "IN")).toBe(false);
    expect(isReservable("coming_soon", "SG")).toBe(false);
  });
});
