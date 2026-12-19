import type { PrismaClient } from "@ibm/db";
import { writeAudit, type ObjectStorage } from "@ibm/platform";
import type { ProcessImage } from "../application/process-image.js";
import type { WatermarkLookup } from "../application/ports.js";

/** Same rule as the worker's watermark text (D-35), read directly so Media needs no Profiles import. */
export class PrismaWatermarkLookup implements WatermarkLookup {
  constructor(private readonly db: PrismaClient) {}

  async watermarkTextFor(ownerId: string): Promise<string | null> {
    const p = await this.db.illustratorProfile.findUnique({ where: { userId: ownerId }, select: { watermarkOptIn: true, user: { select: { displayName: true } } } });
    return p?.watermarkOptIn ? `© ${p.user.displayName}` : null;
  }
}

export interface ReviewItem {
  id: string;
  ownerId: string;
  ownerName: string;
  purpose: string;
  createdAt: Date;
  /** Short-lived signed link to the quarantined file, for the administrator only. */
  previewUrl: string;
}

/** FR-MOD-02: the admin queue of uncertain images and the audited decision. */
export class MediaReview {
  constructor(private readonly db: PrismaClient, private readonly storage: ObjectStorage, private readonly process: ProcessImage) {}

  async list(): Promise<ReviewItem[]> {
    const rows = await this.db.mediaAsset.findMany({
      where: { status: "NEEDS_REVIEW" },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: { id: true, ownerId: true, purpose: true, createdAt: true, quarantineKey: true },
    });
    const owners = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.ownerId) } }, select: { id: true, displayName: true } });
    return Promise.all(rows.map(async (r) => ({
      id: r.id, ownerId: r.ownerId, purpose: r.purpose, createdAt: r.createdAt,
      ownerName: owners.find((o) => o.id === r.ownerId)?.displayName ?? "Deleted user",
      previewUrl: await this.storage.presignGet("quarantine", r.quarantineKey),
    })));
  }

  async decide(adminId: string, mediaId: string, approve: boolean, reason: string | null): Promise<"APPROVED" | "REJECTED"> {
    const status = await this.process.review(mediaId, approve);
    await this.db.$transaction((tx) =>
      writeAudit(tx, { actorId: adminId, actorRole: "ADMINISTRATOR", action: approve ? "media.approve" : "media.reject", targetType: "media", targetId: mediaId, reason: reason ?? undefined }),
    );
    return status;
  }
}
