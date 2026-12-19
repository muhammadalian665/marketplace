import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { AccountErasure, DataExports } from "@ibm/modules/privacy";
import { JOBS } from "./jobs.js";

const logger = new Logger("PrivacyJobs");

/** account-erasure (SDD 10.1): every 5 minutes, so erasure requests run promptly and voluntary ones after 30 days. */
export async function registerPrivacyJobs(boss: PgBoss, erasure: AccountErasure, exports: DataExports): Promise<void> {
  await boss.work(JOBS.dataExport, { batchSize: 1 }, async () => {
    const n = await exports.process();
    if (n > 0) logger.log(`prepared ${n} data export(s)`);
  });
  await boss.work(JOBS.accountErasure, { batchSize: 1 }, async () => {
    const n = await erasure.run();
    if (n > 0) logger.log(`erased ${n} account(s)`);
  });
}
