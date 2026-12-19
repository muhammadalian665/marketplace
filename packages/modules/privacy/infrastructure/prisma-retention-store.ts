import type { PrismaClient } from "@ibm/db";
import type { RetentionStore } from "../application/retention.js";

export class PrismaRetentionStore implements RetentionStore {
  /** `auditDb` connects as the migration role: the app role cannot delete audit rows (append-only, SAD 22). */
  constructor(private readonly db: PrismaClient, private readonly auditDb: PrismaClient = db) {}

  async deleteAuditOlderThan(cutoff: Date): Promise<number> {
    try {
      return (await this.auditDb.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } })).count;
    } catch (e) {
      // Without the migration role the audit purge is skipped, never forced (-1 tells the job).
      if (String(e).includes("permission denied")) return -1;
      throw e;
    }
  }

  async deletePublishedOutboxOlderThan(cutoff: Date): Promise<number> {
    return (await this.db.outboxEvent.deleteMany({ where: { publishedAt: { lt: cutoff } } })).count;
  }

  async takeExpiredExports(now: Date): Promise<string[]> {
    const rows = await this.db.dataExportRequest.findMany({ where: { expiresAt: { lt: now }, storageKey: { not: null } }, select: { id: true, storageKey: true } });
    if (rows.length) await this.db.dataExportRequest.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { storageKey: null } });
    return rows.map((r) => r.storageKey!);
  }

  async deleteExpiredSessionsAndTokens(now: Date): Promise<number> {
    const s = await this.db.session.deleteMany({ where: { OR: [{ absoluteExpiresAt: { lt: now } }, { idleExpiresAt: { lt: now } }] } });
    await this.db.emailVerificationToken.deleteMany({ where: { expiresAt: { lt: now } } });
    await this.db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } });
    return s.count;
  }
}
