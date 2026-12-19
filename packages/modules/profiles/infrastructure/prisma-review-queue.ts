import type { PrismaClient } from "@ibm/db";
import { writeAudit, writeOutbox } from "@ibm/platform";
import { RuleViolationError } from "@ibm/shared";
import type { IllustratorProfileState } from "../domain/illustrator-profile.js";
import type { PendingReview, ReviewQueueStore } from "../application/review-queue.js";
import { PrismaProfilesStore } from "./prisma-profiles-store.js";

export class PrismaReviewQueue implements ReviewQueueStore {
  constructor(private readonly db: PrismaClient) {}

  async listPending(limit: number): Promise<PendingReview[]> {
    const rows = await this.db.$queryRaw<{ user_id: string; display_name: string; bio: string | null; updated_at: Date; approved: bigint }[]>`
      SELECT ip.user_id, u.display_name, ip.bio, ip.updated_at,
             (SELECT count(*) FROM portfolio_items pi JOIN media_assets m ON m.id = pi.media_asset_id
               WHERE pi.illustrator_id = ip.user_id AND m.status = 'APPROVED') AS approved
      FROM illustrator_profiles ip JOIN users u ON u.id = ip.user_id
      WHERE ip.review_status = 'PENDING_REVIEW'
      ORDER BY ip.updated_at ASC LIMIT ${limit}`;
    return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, bio: r.bio, submittedAt: r.updated_at, approvedImages: Number(r.approved) }));
  }

  load(userId: string): Promise<IllustratorProfileState | null> {
    return new PrismaProfilesStore(this.db).getIllustratorProfile(userId);
  }

  async decide(before: IllustratorProfileState, after: IllustratorProfileState, adminId: string, at: Date): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const r = await tx.illustratorProfile.updateMany({
        where: { userId: after.userId, version: before.version },
        data: { reviewStatus: after.reviewStatus, rejectionReason: after.rejectionReason, version: after.version },
      });
      if (r.count !== 1) throw new RuleViolationError("stale", "The profile changed meanwhile. Reload the queue.");
      await writeAudit(tx, {
        actorId: adminId, actorRole: "ADMINISTRATOR", action: `illustrator.${after.reviewStatus === "APPROVED" ? "approve" : "reject"}`,
        targetType: "illustrator_profile", targetId: after.userId, reason: after.rejectionReason ?? undefined,
        before: { reviewStatus: before.reviewStatus }, after: { reviewStatus: after.reviewStatus },
      }, at);
      await writeOutbox(tx, [{
        type: "IllustratorReviewed", aggregateType: "illustrator_profile", aggregateId: after.userId,
        payload: { illustratorId: after.userId, decision: after.reviewStatus, reason: after.rejectionReason }, occurredAt: at,
      }]);
    });
  }
}
