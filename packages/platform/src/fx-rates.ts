import type { PrismaClient } from "@ibm/db";
import type { FxSnapshot } from "@ibm/shared";

/** Newest daily FX snapshot (SDD 11.4); callers decide whether it is fresh enough. */
export async function latestFxSnapshot(db: PrismaClient): Promise<FxSnapshot | null> {
  const newest = await db.fxRate.findFirst({ orderBy: { snapshotDate: "desc" }, select: { snapshotDate: true } });
  if (!newest) return null;
  const rows = await db.fxRate.findMany({ where: { snapshotDate: newest.snapshotDate } });
  return {
    date: newest.snapshotDate.toISOString().slice(0, 10),
    fetchedAt: rows.reduce((a, r) => (r.fetchedAt < a ? r.fetchedAt : a), rows[0]!.fetchedAt),
    unitsPerUsd: Object.fromEntries(rows.map((r) => [r.currency, Number(r.unitsPerUsd)])),
  };
}

/** fx-refresh job: stores one snapshot per day; idempotent per (date, currency). */
export async function saveFxSnapshot(db: PrismaClient, date: string, unitsPerUsd: Record<string, number>, fetchedAt: Date): Promise<void> {
  const snapshotDate = new Date(`${date}T00:00:00Z`);
  for (const [currency, units] of Object.entries(unitsPerUsd))
    await db.fxRate.upsert({
      where: { snapshotDate_currency: { snapshotDate, currency } },
      create: { snapshotDate, currency, unitsPerUsd: units, fetchedAt },
      update: { unitsPerUsd: units, fetchedAt },
    });
}
