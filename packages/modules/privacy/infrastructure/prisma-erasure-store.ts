import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@ibm/db";
import { writeAudit } from "@ibm/platform";
import { uuidv7 } from "@ibm/shared";
import type { ActiveCandidacy, DueErasure, ErasureStore } from "../application/erasure.js";

export const userIdHash = (userId: string) => createHash("sha256").update(userId).digest("hex");

export class PrismaErasureStore implements ErasureStore {
  constructor(private readonly db: PrismaClient) {}

  async due(now: Date, limit: number): Promise<DueErasure[]> {
    const rows = await this.db.deletionRequest.findMany({ where: { status: "PENDING", scheduledFor: { lte: now } }, orderBy: { scheduledFor: "asc" }, take: limit, select: { id: true, userId: true } });
    return rows.map((r) => ({ requestId: r.id, userId: r.userId }));
  }

  async claim(requestId: string): Promise<boolean> {
    return (await this.db.deletionRequest.updateMany({ where: { id: requestId, status: "PENDING" }, data: { status: "PROCESSING" } })).count === 1;
  }

  async role(userId: string) {
    return (await this.db.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role ?? null;
  }

  async openProjects(authorId: string): Promise<string[]> {
    return (await this.db.project.findMany({ where: { authorId, status: { in: ["OPEN", "MATCHED"] } }, select: { id: true } })).map((p) => p.id);
  }

  async activeCandidacies(illustratorId: string): Promise<ActiveCandidacy[]> {
    const rows = await this.db.candidacy.findMany({
      where: { illustratorId, status: { in: ["AWAITING_RESPONSE", "CONSIDERING", "SELECTED"] } },
      select: { id: true, status: true, invitations: { where: { status: "PENDING" }, select: { id: true } } },
    });
    return rows.map((r) => ({ id: r.id, status: r.status as ActiveCandidacy["status"], pendingInvitationId: r.invitations[0]?.id ?? null }));
  }

  async mediaKeys(userId: string) {
    const media = await this.db.mediaAsset.findMany({
      where: { ownerId: userId, status: { not: "RESTRICTED" } },
      select: { purpose: true, originalKey: true, quarantineKey: true, variants: { select: { storageKey: true } } },
    });
    return media.flatMap((m) => [
      ...(m.originalKey ? [{ bucket: "originals" as const, key: m.originalKey }] : []),
      { bucket: "quarantine" as const, key: m.quarantineKey },
      ...m.variants.map((v) => ({ bucket: m.purpose === "ATTACHMENT" ? ("attachments" as const) : ("public-media" as const), key: v.storageKey })),
    ]);
  }

  async erase(requestId: string, userId: string, at: Date): Promise<void> {
    await this.db.$transaction(async (tx) => {
      // Personal fields are overwritten; the row stays so messages, candidacies and metrics keep their references (D-63).
      await tx.user.update({
        where: { id: userId },
        data: { email: `deleted-${randomUUID()}@deleted.invalid`, displayName: "Deleted user", passwordHash: "!", status: "DELETED", emailVerifiedAt: null },
      });
      await tx.authorProfile.updateMany({ where: { userId }, data: { bio: null, country: null, photoMediaId: null } });
      await tx.illustratorProfile.updateMany({ where: { userId }, data: { bio: null, country: null, visibility: "HIDDEN" } });
      await tx.portfolioItem.deleteMany({ where: { illustratorId: userId } });
      // Restricted media stays on the restricted path for legal reasons (D-38).
      await tx.mediaAsset.updateMany({ where: { ownerId: userId, status: { not: "RESTRICTED" } }, data: { status: "DELETED", deletedAt: at } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.mfaSecret.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.favourite.deleteMany({ where: { userId } });
      await tx.deletionLog.upsert({ where: { userIdHash: userIdHash(userId) }, create: { id: uuidv7(at.getTime()), userIdHash: userIdHash(userId), erasedAt: at }, update: { erasedAt: at } });
      await tx.deletionRequest.update({ where: { id: requestId }, data: { status: "COMPLETED", completedAt: at } });
      await writeAudit(tx, { actorId: null, actorRole: "SYSTEM", action: "account.erased", targetType: "user", targetId: userId }, at);
    });
  }

  async fail(requestId: string): Promise<void> {
    await this.db.deletionRequest.update({ where: { id: requestId }, data: { status: "PENDING" } });
  }
}
