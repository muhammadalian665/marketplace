import type { PrismaClient, Tx } from "@ibm/db";
import { writeAudit } from "@ibm/platform";
import { uuidv7 } from "@ibm/shared";
import type { ModerationStore, ReportedMessage, ReportRecord, ReportStatus, ReportTarget } from "../application/moderation.js";

async function action(tx: Tx, a: { adminId: string; reportId: string | null; action: string; targetType: string; targetId: string; reason: string }, at: Date) {
  await tx.moderationAction.create({ data: { id: uuidv7(at.getTime()), reportId: a.reportId, adminId: a.adminId, action: a.action, targetType: a.targetType, targetId: a.targetId, reason: a.reason } });
  await writeAudit(tx, { actorId: a.adminId, actorRole: "ADMINISTRATOR", action: a.action, targetType: a.targetType, targetId: a.targetId, reason: a.reason }, at);
}

export class PrismaModerationStore implements ModerationStore {
  constructor(private readonly db: PrismaClient) {}

  async canReport(userId: string, type: ReportTarget, id: string): Promise<boolean> {
    switch (type) {
      case "PROJECT":
        return (await this.db.project.count({ where: { id, status: { not: "DRAFT" } } })) > 0;
      case "PROFILE":
        return (await this.db.user.count({ where: { id, NOT: { id: userId } } })) > 0;
      case "IMAGE":
        return (await this.db.mediaAsset.count({ where: { id } })) > 0;
      case "MESSAGE":
        return (await this.db.message.count({ where: { id, conversation: { OR: [{ authorId: userId }, { illustratorId: userId }] } } })) > 0;
    }
  }

  async insertReport(r: { id: string; reporterId: string; targetType: ReportTarget; targetId: string; reason: string; details: string | null }): Promise<void> {
    await this.db.report.create({ data: r });
  }

  private async label(type: ReportTarget, id: string): Promise<string> {
    if (type === "PROJECT") return (await this.db.project.findUnique({ where: { id }, select: { title: true } }))?.title ?? "Project";
    if (type === "PROFILE") return (await this.db.user.findUnique({ where: { id }, select: { displayName: true } }))?.displayName ?? "User";
    if (type === "MESSAGE") return (await this.db.message.findUnique({ where: { id }, select: { body: true } }))?.body.slice(0, 120) ?? "Message";
    return "Image";
  }

  async listReports(status: ReportStatus | null, limit: number): Promise<ReportRecord[]> {
    const rows = await this.db.report.findMany({ where: status ? { status } : {}, orderBy: { createdAt: "asc" }, take: limit });
    return Promise.all(rows.map(async (r) => ({ ...r, targetType: r.targetType as ReportTarget, status: r.status as ReportStatus, targetLabel: await this.label(r.targetType as ReportTarget, r.targetId) })));
  }

  async getReport(id: string): Promise<ReportRecord | null> {
    const r = await this.db.report.findUnique({ where: { id } });
    return r ? { ...r, targetType: r.targetType as ReportTarget, status: r.status as ReportStatus, targetLabel: await this.label(r.targetType as ReportTarget, r.targetId) } : null;
  }

  async resolveReport(id: string, adminId: string, status: "ACTIONED" | "DISMISSED", outcome: string, at: Date): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await tx.report.updateMany({ where: { id, status: { in: ["OPEN", "IN_REVIEW"] } }, data: { status, outcome, handledBy: adminId, handledAt: at, version: { increment: 1 } } });
      if (r.count !== 1) return false;
      await writeAudit(tx, { actorId: adminId, actorRole: "ADMINISTRATOR", action: `report.${status.toLowerCase()}`, targetType: "report", targetId: id, reason: outcome }, at);
      return true;
    });
  }

  async setProjectModeration(adminId: string, projectId: string, status: "HIDDEN" | "VISIBLE", reason: string, reportId: string | null, at: Date): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await tx.project.updateMany({ where: { id: projectId }, data: { moderationStatus: status, version: { increment: 1 } } });
      if (r.count !== 1) return false;
      await action(tx, { adminId, reportId, action: status === "HIDDEN" ? "project.hide" : "project.restore", targetType: "project", targetId: projectId, reason }, at);
      return true;
    });
  }

  async setAccountSuspended(adminId: string, userId: string, suspended: boolean, reason: string, reportId: string | null, at: Date): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await tx.user.updateMany({ where: { id: userId, status: suspended ? "ACTIVE" : "SUSPENDED" }, data: { status: suspended ? "SUSPENDED" : "ACTIVE" } });
      if (r.count !== 1) return (await tx.user.count({ where: { id: userId } })) > 0;
      if (suspended) await tx.session.deleteMany({ where: { userId } });
      await action(tx, { adminId, reportId, action: suspended ? "account.suspend" : "account.reinstate", targetType: "user", targetId: userId, reason }, at);
      return true;
    });
  }

  async conversationForReport(adminId: string, reportId: string, messageId: string, at: Date): Promise<ReportedMessage[]> {
    const m = await this.db.message.findUnique({ where: { id: messageId }, select: { conversationId: true } });
    if (!m) return [];
    await this.db.$transaction((tx) =>
      writeAudit(tx, { actorId: adminId, actorRole: "ADMINISTRATOR", action: "conversation.read", targetType: "conversation", targetId: m.conversationId, reason: `report ${reportId}` }, at),
    );
    const rows = await this.db.message.findMany({ where: { conversationId: m.conversationId }, orderBy: { id: "asc" }, take: 500, select: { id: true, senderId: true, body: true, createdAt: true } });
    const users = await this.db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.senderId))] } }, select: { id: true, displayName: true } });
    return rows.map((r) => ({ ...r, senderName: users.find((u) => u.id === r.senderId)?.displayName ?? "Deleted user" }));
  }
}

export class PrismaRestrictedMediaStore {
  constructor(private readonly db: PrismaClient) {}

  async suspendForRestrictedMedia(ownerId: string, mediaId: string, at: Date): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.user.updateMany({ where: { id: ownerId, status: { not: "DELETED" } }, data: { status: "SUSPENDED" } });
      await tx.session.deleteMany({ where: { userId: ownerId } });
      const already = await tx.moderationAction.count({ where: { targetId: mediaId, action: "media.restricted" } });
      if (already) return;
      await tx.moderationAction.create({ data: { id: uuidv7(at.getTime()), adminId: ownerId, action: "media.restricted", targetType: "media", targetId: mediaId, reason: "Automated screening: suspected CSAM", restricted: true } });
      await writeAudit(tx, { actorId: null, actorRole: "SYSTEM", action: "account.suspend.restricted_media", targetType: "user", targetId: ownerId, reason: `media ${mediaId}` }, at);
    });
  }
}
