import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { PrismaClient } from "@ibm/db";
import { saveFxSnapshot, writeAudit } from "@ibm/platform";
import { SUPPORTED_CURRENCIES as CURRENCIES } from "@ibm/shared";
import { JOBS } from "./jobs.js";

const logger = new Logger("DiscoveryJobs");

/** D-82 threshold: the most-shown 10% of eligible illustrators may take at most 35% of impressions. */
export const FAIRNESS_THRESHOLD = 0.35;

/** Share of impressions over the last 30 days that went to the most-shown 10% of illustrators. */
export async function topDecileShare(db: PrismaClient): Promise<{ share: number | null; illustrators: number }> {
  const rows = await db.$queryRaw<{ total: bigint }[]>`
    SELECT sum(impressions)::bigint AS total FROM search_impressions_daily
    WHERE day >= current_date - 30 GROUP BY illustrator_id ORDER BY total DESC`;
  const totals = rows.map((r) => Number(r.total));
  const all = totals.reduce((a, b) => a + b, 0);
  if (all === 0) return { share: null, illustrators: 0 };
  const top = totals.slice(0, Math.max(1, Math.ceil(totals.length * 0.1))).reduce((a, b) => a + b, 0);
  return { share: top / all, illustrators: totals.length };
}

/** fx-refresh (daily 01:00 UTC) and search-impressions-rollup (hourly), SDD 10.1 and 11. */
export async function registerDiscoveryJobs(boss: PgBoss, db: PrismaClient, oxrAppId: string | undefined): Promise<void> {
  await boss.work(JOBS.fxRefresh, { batchSize: 1 }, async () => {
    if (!oxrAppId) {
      logger.warn("OXR_APP_ID not set: no FX snapshot; price filters stay same-currency (SDD 11.4)");
      return;
    }
    const res = await fetch(`https://openexchangerates.org/api/latest.json?app_id=${encodeURIComponent(oxrAppId)}&symbols=${CURRENCIES.join(",")}`);
    if (!res.ok) throw new Error(`Exchange-rate API answered ${res.status}`);
    const body = (await res.json()) as { timestamp: number; rates: Record<string, number> };
    const date = new Date(body.timestamp * 1000).toISOString().slice(0, 10);
    await saveFxSnapshot(db, date, body.rates, new Date());
    logger.log(`FX snapshot ${date} saved`);
  });

  await boss.work(JOBS.searchImpressionsRollup, { batchSize: 1 }, async () => {
    const { share, illustrators } = await topDecileShare(db);
    if (share !== null && share > FAIRNESS_THRESHOLD) {
      // Recorded for administrators; the dashboard shows the same share (D-82).
      await db.$transaction((tx) =>
        writeAudit(tx, { actorId: null, actorRole: "SYSTEM", action: "fairness.threshold_exceeded", targetType: "search", targetId: "00000000-0000-0000-0000-000000000000", reason: `${Math.round(share * 100)}% of impressions to the top 10% of ${illustrators} illustrators` }),
      );
      logger.warn(`fairness threshold exceeded: ${Math.round(share * 100)}%`);
    }
  });
}
