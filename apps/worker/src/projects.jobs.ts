import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { DeadlineReminders } from "@ibm/modules/projects";
import { JOBS } from "./jobs.js";

const logger = new Logger("ProjectJobs");

/** deadline-check (SDD 10.1): daily at 06:00 UTC (SCHEDULES). */
export async function registerProjectJobs(boss: PgBoss, reminders: DeadlineReminders): Promise<void> {
  await boss.work(JOBS.deadlineCheck, { batchSize: 1 }, async () => {
    const n = await reminders.run(new Date());
    if (n > 0) logger.log(`reminded ${n} author(s) about passed deadlines`);
  });
}
