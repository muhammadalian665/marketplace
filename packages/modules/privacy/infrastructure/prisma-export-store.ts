import type { PrismaClient } from "@ibm/db";
import type { ExportRecord, ExportStore } from "../application/data-export.js";

export class PrismaExportStore implements ExportStore {
  constructor(private readonly db: PrismaClient) {}

  async create(id: string, userId: string): Promise<void> {
    await this.db.dataExportRequest.create({ data: { id, userId } });
  }

  get(id: string): Promise<ExportRecord | null> {
    return this.db.dataExportRequest.findUnique({ where: { id } });
  }

  openFor(userId: string): Promise<ExportRecord | null> {
    return this.db.dataExportRequest.findFirst({ where: { userId, status: { in: ["PENDING", "PROCESSING"] } } });
  }

  async claimPending(limit: number): Promise<ExportRecord[]> {
    const rows = await this.db.dataExportRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: limit });
    const claimed: ExportRecord[] = [];
    for (const r of rows)
      if ((await this.db.dataExportRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "PROCESSING" } })).count === 1) claimed.push(r);
    return claimed;
  }

  async collect(userId: string) {
    const [user, author, illustrator, projects, candidacies, messages, favourites, consents, prefs, media] = await Promise.all([
      this.db.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true, role: true, timeZone: true, createdAt: true, emailVerifiedAt: true } }),
      this.db.authorProfile.findUnique({ where: { userId }, select: { bio: true, country: true } }),
      this.db.illustratorProfile.findUnique({ where: { userId }, select: { bio: true, country: true, availability: true, priceMin32Minor: true, priceMax32Minor: true, priceCurrency: true, reviewStatus: true, visibility: true } }),
      this.db.project.findMany({ where: { authorId: userId }, select: { id: true, title: true, publicSummary: true, brief: true, status: true, deadline: true, createdAt: true } }),
      this.db.candidacy.findMany({ where: { illustratorId: userId }, select: { id: true, projectId: true, status: true, source: true, createdAt: true, application: { select: { message: true } } } }),
      this.db.message.findMany({ where: { senderId: userId }, orderBy: { id: "asc" }, select: { conversationId: true, body: true, createdAt: true } }),
      this.db.favourite.findMany({ where: { userId }, select: { targetType: true, targetId: true, createdAt: true } }),
      this.db.marketingConsent.findMany({ where: { userId }, select: { granted: true, source: true, wordingVersion: true, recordedAt: true } }),
      this.db.notificationPreference.findMany({ where: { userId }, select: { category: true, emailOn: true } }),
      this.db.mediaAsset.findMany({ where: { ownerId: userId, status: "APPROVED", originalKey: { not: null } }, select: { id: true, purpose: true, contentType: true, originalKey: true } }),
    ]);
    // BigInt is not JSON; prices become strings of minor units.
    const ill = illustrator && { ...illustrator, priceMin32Minor: illustrator.priceMin32Minor?.toString() ?? null, priceMax32Minor: illustrator.priceMax32Minor?.toString() ?? null };
    const ext = (t: string | null) => (t === "image/png" ? "png" : t === "image/webp" ? "webp" : "jpg");
    return {
      data: { account: user, authorProfile: author, illustratorProfile: ill, projects, candidacies, messagesSent: messages, favourites, marketingConsents: consents, emailPreferences: prefs },
      originals: media.map((m) => ({ name: `${m.purpose.toLowerCase()}-${m.id}.${ext(m.contentType)}`, key: m.originalKey! })),
    };
  }

  async complete(id: string, storageKey: string, readyAt: Date, expiresAt: Date): Promise<void> {
    await this.db.dataExportRequest.update({ where: { id }, data: { status: "COMPLETED", storageKey, readyAt, expiresAt } });
  }

  async fail(id: string): Promise<void> {
    await this.db.dataExportRequest.update({ where: { id }, data: { status: "FAILED" } });
  }
}
