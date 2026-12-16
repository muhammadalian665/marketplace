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

/** API shape of money (SDD 5.1): minor units as a JSON number, plus the ISO 4217 code. */
export interface MoneyJson {
  amountMinor: number;
  currency: Currency;
}

export function moneyToJson(m: Money | null): MoneyJson | null {
  if (!m) return null;
  if (m.amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Amount too large for JSON");
  return { amountMinor: Number(m.amountMinor), currency: m.currency };
}

export function moneyFromJson(j: MoneyJson | null | undefined): Money | null {
  return j ? money(BigInt(j.amountMinor), j.currency) : null;
}
