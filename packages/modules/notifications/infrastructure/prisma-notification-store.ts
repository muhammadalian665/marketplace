import { Prisma, type PrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import type { PreferenceCategory } from "../domain/matrix.js";
import type { EmailJob, EventContext, NotificationRecord, NotificationStore, Recipient } from "../application/ports.js";

/** Wording version shown beside the marketing tick box (D-40). */
export const MARKETING_WORDING_VERSION = "2026-12";

export class PrismaNotificationStore implements NotificationStore {
  constructor(private readonly db: PrismaClient) {}

  async digestItems(types: string[], since: Date): Promise<{ userId: string; titles: string[] }[]> {
    const rows = await this.db.notification.findMany({ where: { type: { in: types }, createdAt: { gte: since } }, orderBy: { createdAt: "asc" }, select: { userId: true, payload: true } });
    const by = new Map<string, string[]>();
    for (const r of rows) by.set(r.userId, [...(by.get(r.userId) ?? []), String((r.payload as { title?: string }).title ?? "")]);
    return [...by].map(([userId, titles]) => ({ userId, titles }));
  }

  async activeCandidacies(projectId: string): Promise<string[]> {
    return (await this.db.candidacy.findMany({ where: { projectId, status: { in: ["AWAITING_RESPONSE", "CONSIDERING", "SELECTED"] } }, select: { id: true } })).map((c) => c.id);
  }

  async isBlocked(illustratorId: string, authorId: string): Promise<boolean> {
    return (await this.db.block.count({ where: { blockerId: illustratorId, blockedId: authorId } })) > 0;
  }

  async context(payload: Record<string, unknown>): Promise<EventContext | null> {
    const candidacyId = typeof payload.candidacyId === "string" ? payload.candidacyId : null;
    if (!candidacyId && typeof payload.illustratorId === "string" && typeof payload.decision === "string") {
      // Review outcome (FR-PROF-04): the title carries the decision and any reason.
      const title = payload.decision === "APPROVED"
        ? "Your illustrator profile was approved: authors can now find and invite you"
        : `Your illustrator profile needs changes: ${String(payload.reason ?? "")}`;
      return { projectId: "", projectTitle: title, authorId: "", authorName: "", illustratorId: payload.illustratorId, illustratorName: "" };
    }
    if (!candidacyId) {
      // Project events with no candidacy concern the author only.
      const projectId = typeof payload.projectId === "string" ? payload.projectId : null;
      const p = projectId ? await this.db.project.findUnique({ where: { id: projectId }, select: { title: true, authorId: true } }).catch(() => null) : null;
      if (!p || !projectId) return null;
      return { projectId, projectTitle: p.title, authorId: p.authorId, authorName: "", illustratorId: "", illustratorName: "" };
    }
    const c = await this.db.candidacy.findUnique({
      where: { id: candidacyId },
      select: { illustratorId: true, projectId: true },
    });
    if (!c) return null;
    const project = await this.db.project.findUnique({ where: { id: c.projectId }, select: { title: true, authorId: true } });
    if (!project) return null;
    const users = await this.db.user.findMany({ where: { id: { in: [project.authorId, c.illustratorId] } }, select: { id: true, displayName: true } });
    const name = (id: string) => users.find((u) => u.id === id)?.displayName ?? "Deleted user";
    return {
      projectId: c.projectId, projectTitle: project.title,
      authorId: project.authorId, authorName: name(project.authorId),
      illustratorId: c.illustratorId, illustratorName: name(c.illustratorId),
    };
  }

  async insert(n: { id: string; userId: string; eventId: string; type: string; title: string; link: string }): Promise<void> {
    await this.db.notification.upsert({
      where: { eventId_userId: { eventId: n.eventId, userId: n.userId } },
      create: { id: n.id, userId: n.userId, eventId: n.eventId, type: n.type, payload: { title: n.title, link: n.link } },
      update: {},
    });
  }

  async list(userId: string, limit: number): Promise<NotificationRecord[]> {
    const rows = await this.db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: limit });
    return rows.map((r) => {
      const p = r.payload as { title?: string; link?: string };
      return { id: r.id, type: r.type, title: p.title ?? r.type, link: p.link ?? "/", readAt: r.readAt, createdAt: r.createdAt };
    });
  }

  unreadCount(userId: string): Promise<number> {
    return this.db.notification.count({ where: { userId, readAt: null } });
  }

  async markAllRead(userId: string, at: Date): Promise<void> {
    await this.db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: at } });
  }

  async preferences(userId: string): Promise<Partial<Record<PreferenceCategory, boolean>>> {
    const rows = await this.db.notificationPreference.findMany({ where: { userId } });
    return Object.fromEntries(rows.map((r) => [r.category, r.emailOn]));
  }

  async setPreference(userId: string, category: PreferenceCategory, emailOn: boolean): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.notificationPreference.upsert({
        where: { userId_category: { userId, category } },
        create: { userId, category, emailOn },
        update: { emailOn },
      });
      // Marketing consent history: timestamp, source and wording version (D-40, FR-NOTIF-04).
      if (category === "marketing")
        await tx.marketingConsent.create({ data: { id: uuidv7(), userId, granted: emailOn, source: "account-settings", wordingVersion: MARKETING_WORDING_VERSION, recordedAt: new Date() } });
    });
  }

  async recipient(userId: string): Promise<Recipient | null> {
    const u = await this.db.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true, status: true } });
    return u ? { email: u.email, displayName: u.displayName, status: u.status } : null;
  }

  async claimDelivery(job: EmailJob): Promise<boolean> {
    try {
      await this.db.emailDelivery.create({
        data: { id: uuidv7(), idempotencyKey: job.key, userId: job.userId, template: job.template, category: job.category === "marketing" ? "MARKETING" : job.category === "digests" ? "DIGEST" : "SERVICE" },
      });
      return true;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      // A retry after a failed send may try again; anything sent or suppressed is final.
      const r = await this.db.emailDelivery.updateMany({ where: { idempotencyKey: job.key, status: { in: ["QUEUED", "FAILED"] } }, data: { attempts: { increment: 1 } } });
      return r.count === 1;
    }
  }

  async finishDelivery(key: string, o: { status: "SENT" | "SUPPRESSED" | "FAILED"; providerMessageId?: string; error?: string; at: Date }): Promise<void> {
    await this.db.emailDelivery.update({
      where: { idempotencyKey: key },
      data: { status: o.status, providerMessageId: o.providerMessageId ?? null, lastError: o.error?.slice(0, 500) ?? null, sentAt: o.status === "SENT" ? o.at : null },
    });
  }
}
