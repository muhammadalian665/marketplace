import PgBoss from "pg-boss";

/** Job catalogue (SDD 10.1). Cron schedules are in UTC. */
export const JOBS = {
  sendEmail: "send-email",
  messageEmailCheck: "message-email-check",
  processImage: "process-image",
  expireInvitations: "expire-invitations",
  deadlineCheck: "deadline-check",
  fxRefresh: "fx-refresh",
  searchImpressionsRollup: "search-impressions-rollup",
  dataExport: "data-export",
  accountErasure: "account-erasure",
  retentionSweep: "retention-sweep",
  mediaReconciliation: "media-reconciliation",
  sessionCleanup: "session-cleanup",
  dailyDigest: "daily-digest",
} as const;
export type JobName = (typeof JOBS)[keyof typeof JOBS];

export const SCHEDULES: { name: JobName; cron: string }[] = [
  { name: JOBS.expireInvitations, cron: "*/5 * * * *" },
  { name: JOBS.accountErasure, cron: "*/5 * * * *" },
  { name: JOBS.dataExport, cron: "* * * * *" },
  { name: JOBS.dailyDigest, cron: "0 7 * * *" },
  { name: JOBS.deadlineCheck, cron: "0 6 * * *" },
  { name: JOBS.fxRefresh, cron: "0 1 * * *" },
  { name: JOBS.searchImpressionsRollup, cron: "0 * * * *" },
  { name: JOBS.retentionSweep, cron: "30 2 * * *" },
  { name: JOBS.mediaReconciliation, cron: "0 3 * * *" },
  { name: JOBS.sessionCleanup, cron: "30 3 * * *" },
];

/** Retries per SDD 10.1: 5 with exponential backoff unless stated, then the dead-letter queue. */
export const RETRY = { retryLimit: 5, retryDelay: 30, retryBackoff: true } as const;
export const DEAD_LETTER = "dead-letter";

/**
 * Runtime instance used by the worker and the API (for enqueueing). It never changes
 * schema: the pgboss schema is installed by scripts/migrate-pgboss.ts with the migration role.
 */
export function createBoss(connectionString: string, opts: { worker: boolean }): PgBoss {
  return new PgBoss({
    connectionString,
    schema: "pgboss",
    migrate: false,
    supervise: opts.worker,
    schedule: opts.worker,
    max: 5,
  });
}

/**
 * Creates queues. pg-boss v10 creates one table per queue, so this runs with the
 * migration role in scripts/migrate-pgboss.ts, never at runtime. Idempotent.
 */
export async function ensureQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(DEAD_LETTER).catch(ignoreExists);
  for (const name of Object.values(JOBS)) {
    await boss.createQueue(name, { name, ...RETRY, deadLetter: DEAD_LETTER }).catch(ignoreExists);
  }
}

/** Registers cron schedules (row writes only); idempotent, run at worker start. */
export async function ensureSchedules(boss: PgBoss): Promise<void> {
  for (const s of SCHEDULES) await boss.schedule(s.name, s.cron, {}, { tz: "UTC" });
}

function ignoreExists(e: unknown): void {
  if (!(e instanceof Error) || !/already exists/i.test(e.message)) throw e;
}
