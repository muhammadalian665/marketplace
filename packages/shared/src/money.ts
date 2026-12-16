/** Money: integer minor units plus ISO 4217 code; never floating point (D-03, SAD section 18). */
export const SUPPORTED_CURRENCIES = ["GBP", "USD", "EUR", "PKR", "CAD", "AUD", "INR"] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export interface Money {
  readonly amountMinor: bigint;
  readonly currency: Currency;
}

export function money(amountMinor: bigint | number, currency: Currency): Money {
  const a = BigInt(amountMinor);
  if (a < 0n) throw new RangeError("Money cannot be negative");
  return Object.freeze({ amountMinor: a, currency });
}

export function isCurrency(v: string): v is Currency {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(v);
}
