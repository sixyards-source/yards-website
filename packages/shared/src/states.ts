/** State machines. Every transition not listed here is illegal and throws. */

export const SAREE_STATUSES = [
  "draft", "coming_soon", "available", "reserved", "sold", "returned", "withdrawn",
] as const;
export type SareeStatus = (typeof SAREE_STATUSES)[number];

export const RESERVATION_STATUSES = ["active", "converted", "expired", "released"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const ORDER_STATUSES = [
  "pending_payment", "paid", "packed", "shipped", "delivered", "completed",
  "cancelled", "expired",
  "return_requested", "return_approved", "return_received", "refunded", "return_declined",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

type Machine<S extends string> = Readonly<Record<S, readonly S[]>>;

export const SAREE_TRANSITIONS: Machine<SareeStatus> = {
  draft: ["coming_soon", "available", "withdrawn"],
  coming_soon: ["available", "withdrawn"],
  available: ["reserved", "withdrawn"],
  reserved: ["available", "sold", "withdrawn"],
  sold: ["returned", "withdrawn"],
  returned: ["available", "withdrawn"],
  withdrawn: [],
};

export const RESERVATION_TRANSITIONS: Machine<ReservationStatus> = {
  active: ["converted", "expired", "released"],
  converted: [],
  expired: [],
  released: [],
};

export const ORDER_TRANSITIONS: Machine<OrderStatus> = {
  pending_payment: ["paid", "cancelled", "expired"],
  paid: ["packed", "cancelled"],
  packed: ["shipped"],
  shipped: ["delivered"],
  delivered: ["completed", "return_requested"],
  completed: [],
  cancelled: [],
  expired: [],
  return_requested: ["return_approved", "return_declined"],
  return_approved: ["return_received"],
  return_received: ["refunded"],
  refunded: [],
  return_declined: [],
};

export class IllegalTransitionError extends Error {
  constructor(kind: string, from: string, to: string) {
    super(`Illegal ${kind} transition: ${from} -> ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function canTransition<S extends string>(machine: Machine<S>, from: S, to: S): boolean {
  return machine[from].includes(to);
}

export function assertTransition<S extends string>(
  kind: string,
  machine: Machine<S>,
  from: S,
  to: S,
): void {
  if (!canTransition(machine, from, to)) throw new IllegalTransitionError(kind, from, to);
}

/** Only pieces that are available and physically in Singapore can be reserved. */
export function isReservable(status: SareeStatus, location: "SG" | "IN"): boolean {
  return status === "available" && location === "SG";
}
