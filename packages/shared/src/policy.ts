/** Deny-by-default authorisation. Every admin route declares one of these actions. */

export const ROLES = ["owner", "staff", "support"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  "inventory.read", "inventory.write", "inventory.cost.read", "inventory.cost.write",
  "orders.read", "orders.write", "payments.confirm", "refunds.write", "reversals.write",
  "shipping.write", "customers.read", "customers.pii.read", "customers.write",
  "finance.read", "content.write", "settings.write", "team.write", "audit.read", "enquiries.write",
] as const;
export type Action = (typeof ACTIONS)[number];

const GRANTS: Readonly<Record<Role, ReadonlySet<Action>>> = {
  owner: new Set(ACTIONS),
  staff: new Set<Action>([
    "inventory.read", "inventory.write", "orders.read", "orders.write", "payments.confirm",
    "shipping.write", "customers.read", "customers.pii.read", "enquiries.write", "content.write",
  ]),
  support: new Set<Action>(["inventory.read", "orders.read", "customers.read", "enquiries.write"]),
};

export interface Actor {
  readonly role: Role;
  readonly active: boolean;
}

export function can(actor: Actor | null | undefined, action: Action): boolean {
  if (!actor || !actor.active) return false;
  return GRANTS[actor.role].has(action);
}

/** Actions that need a fresh second factor (TOTP within the last 15 minutes). */
export const STEP_UP: ReadonlySet<Action> = new Set<Action>([
  "inventory.cost.read", "inventory.cost.write", "payments.confirm", "refunds.write", "reversals.write",
  "finance.read", "settings.write", "team.write", "customers.write",
]);
