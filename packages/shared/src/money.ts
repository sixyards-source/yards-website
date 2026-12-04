/** Money is always an integer number of Singapore cents. Never use floats for money. */
export type Cents = number & { readonly __brand: "Cents" };

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid cents amount: ${value}`);
  }
  return value as Cents;
}

export function addCents(...values: readonly Cents[]): Cents {
  return cents(values.reduce<number>((sum, v) => sum + v, 0));
}

/** "S$98.00" (en-SG). */
export function formatSGD(value: Cents): string {
  const dollars = Math.floor(value / 100);
  const rest = String(value % 100).padStart(2, "0");
  return `S$${dollars.toLocaleString("en-SG")}.${rest}`;
}

/** Parse "98", "98.5", "98.50", "1,098.00" into cents. Rejects anything else. */
export function parseSGD(input: string): Cents {
  const clean = input.trim().replace(/^S?\$/i, "").replaceAll(",", "");
  const [wholePart = "", fracPart, ...extra] = clean.split(".");
  const ok =
    extra.length === 0 &&
    /^\d{1,7}$/.test(wholePart) &&
    (fracPart === undefined || /^\d{1,2}$/.test(fracPart));
  if (!ok) throw new RangeError(`Invalid S$ amount: ${input}`);
  const whole = Number(wholePart);
  const frac = Number((fracPart ?? "0").padEnd(2, "0"));
  return cents(whole * 100 + frac);
}
