import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { AccountErasure, DataExports, RetentionSweep } from "@ibm/modules/privacy";
import { JOBS } from "./jobs.js";

const logger = new Logger("PrivacyJobs");

/** account-erasure (SDD 10.1): every 5 minutes, so erasure requests run promptly and voluntary ones after 30 days. */
export async function registerPrivacyJobs(boss: PgBoss, erasure: AccountErasure, exports: DataExports, retention: RetentionSweep): Promise<void> {
  // retention-sweep (nightly, D-65) and session-cleanup (nightly), SDD 10.1.
  await boss.work(JOBS.retentionSweep, { batchSize: 1 }, async () => {
    const r = await retention.run(new Date());
    logger.log(`retention: ${r.audit} audit rows, ${r.outbox} outbox rows, ${r.exports} export files removed`);
  });
  await boss.work(JOBS.sessionCleanup, { batchSize: 1 }, async () => {
    await retention.cleanSessions(new Date());
  });
  await boss.work(JOBS.dataExport, { batchSize: 1 }, async () => {
    const n = await exports.process();
    if (n > 0) logger.log(`prepared ${n} data export(s)`);
  });
  await boss.work(JOBS.accountErasure, { batchSize: 1 }, async () => {
    const n = await erasure.run();
    if (n > 0) logger.log(`erased ${n} account(s)`);
  });
}
