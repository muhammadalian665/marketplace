/**
 * Approximate currency conversion through USD (SDD 11.4, D-78, D-81). A snapshot older than
 * 72 hours is not used: price filters then match same-currency records only.
 */
export const FX_MAX_AGE_HOURS = 72;

export interface FxSnapshot {
  /** "YYYY-MM-DD" of the rates. */
  date: string;
  fetchedAt: Date;
  unitsPerUsd: Record<string, number>;
}

export function usableSnapshot(s: FxSnapshot | null, now: Date): FxSnapshot | null {
  if (!s) return null;
  return now.getTime() - s.fetchedAt.getTime() <= FX_MAX_AGE_HOURS * 3_600_000 ? s : null;
}

/** Converts minor units between currencies that share the same minor-unit exponent (all launch currencies use 2). */
export function convertMinor(amountMinor: number, from: string, to: string, s: FxSnapshot | null): number | null {
  if (from === to) return amountMinor;
  const a = s?.unitsPerUsd[from];
  const b = s?.unitsPerUsd[to];
  if (!a || !b) return null;
  return Math.round((amountMinor / a) * b);
}
