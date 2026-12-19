/** D-65 retention schedule as applied inside the database (SAD 22, policy pending legal review). */
export const RETENTION = {
  auditLogMonths: 24,
  publishedOutboxDays: 30,
} as const;

export interface RetentionStore {
  deleteAuditOlderThan(cutoff: Date): Promise<number>;
  deletePublishedOutboxOlderThan(cutoff: Date): Promise<number>;
  /** Export files whose 7-day link has ended: their keys, after clearing them from the rows. */
  takeExpiredExports(now: Date): Promise<string[]>;
  deleteExpiredSessionsAndTokens(now: Date): Promise<number>;
}

/** retention-sweep and session-cleanup jobs (SDD 10.1, FR-PRIV-03). */
export class RetentionSweep {
  constructor(private readonly store: RetentionStore, private readonly removeExport: (key: string) => Promise<void>) {}

  async run(now: Date): Promise<{ audit: number; outbox: number; exports: number }> {
    const auditCutoff = new Date(now);
    auditCutoff.setUTCMonth(auditCutoff.getUTCMonth() - RETENTION.auditLogMonths);
    const audit = await this.store.deleteAuditOlderThan(auditCutoff);
    const outbox = await this.store.deletePublishedOutboxOlderThan(new Date(now.getTime() - RETENTION.publishedOutboxDays * 86_400_000));
    const keys = await this.store.takeExpiredExports(now);
    for (const k of keys) await this.removeExport(k).catch(() => undefined);
    return { audit, outbox, exports: keys.length };
  }

  cleanSessions(now: Date): Promise<number> {
    return this.store.deleteExpiredSessionsAndTokens(now);
  }
}
