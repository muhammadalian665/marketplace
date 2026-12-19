import type { PrismaClient } from "@ibm/db";
import { writeAudit } from "@ibm/platform";
import type { DeletionRequestRecord, DeletionStore } from "../application/deletion.js";

export class PrismaDeletionStore implements DeletionStore {
  constructor(private readonly db: PrismaClient) {}

  async pending(userId: string): Promise<DeletionRequestRecord | null> {
    const r = await this.db.deletionRequest.findFirst({ where: { userId, status: { in: ["PENDING", "PROCESSING"] } }, orderBy: { createdAt: "desc" } });
    return r ? { id: r.id, userId: r.userId, isErasureRequest: r.isErasureRequest, status: r.status, scheduledFor: r.scheduledFor } : null;
  }

  async schedule(r: DeletionRequestRecord): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.deletionRequest.create({ data: { id: r.id, userId: r.userId, isErasureRequest: r.isErasureRequest, status: "PENDING", scheduledFor: r.scheduledFor } });
      // Deactivate at once (FR-PRIV-02): out of search, no emails, signed out everywhere.
      await tx.user.update({ where: { id: r.userId }, data: { status: "PENDING_DELETION" } });
      await tx.session.deleteMany({ where: { userId: r.userId } });
      await writeAudit(tx, { actorId: r.userId, actorRole: "SYSTEM", action: r.isErasureRequest ? "account.erasure_requested" : "account.deletion_scheduled", targetType: "user", targetId: r.userId });
    });
  }

  async cancel(requestId: string, userId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.deletionRequest.update({ where: { id: requestId }, data: { status: "CANCELLED" } });
      await tx.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
      await writeAudit(tx, { actorId: userId, actorRole: "SYSTEM", action: "account.deletion_cancelled", targetType: "user", targetId: userId });
    });
  }
}
