import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { ExpireInvitations } from "@ibm/modules/candidacy";
import { JOBS } from "./jobs.js";

const logger = new Logger("CandidacyJobs");

/** UC-15: the 5-minute schedule (SCHEDULES) runs the invitation expiry (FR-CAND-05). */
export async function registerCandidacyJobs(boss: PgBoss, expire: ExpireInvitations): Promise<void> {
  await boss.work(JOBS.expireInvitations, { batchSize: 1 }, async () => {
    const n = await expire.run();
    if (n > 0) logger.log(`expired ${n} invitation(s)`);
  });
}
