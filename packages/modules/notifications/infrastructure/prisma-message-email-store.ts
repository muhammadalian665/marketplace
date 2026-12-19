import type { PrismaClient } from "@ibm/db";
import type { MessageEmailState, MessageEmailStore } from "../application/message-email-rule.js";

export class PrismaMessageEmailStore implements MessageEmailStore {
  constructor(private readonly db: PrismaClient) {}

  async state(conversationId: string, recipientId: string): Promise<MessageEmailState | null> {
    const c = await this.db.conversation.findUnique({
      where: { id: conversationId },
      select: {
        authorId: true, illustratorId: true, projectId: true,
        mutes: { where: { userId: recipientId }, select: { userId: true } },
        readPositions: { where: { userId: recipientId }, select: { lastReadMessageId: true, emailSentAt: true } },
      },
    });
    if (!c || (c.authorId !== recipientId && c.illustratorId !== recipientId)) return null;
    const senderId = c.authorId === recipientId ? c.illustratorId : c.authorId;
    const [sender, project] = await Promise.all([
      this.db.user.findUnique({ where: { id: senderId }, select: { displayName: true } }),
      this.db.project.findUnique({ where: { id: c.projectId }, select: { title: true } }),
    ]);
    const rp = c.readPositions[0];
    const lastRead = rp?.lastReadMessageId ?? null;
    return {
      // A blocked author's messages never email the illustrator who blocked them (SDD 10.2).
      muted: c.mutes.length > 0 || (recipientId === c.illustratorId && (await this.db.block.count({ where: { blockerId: c.illustratorId, blockedId: c.authorId } })) > 0),
      emailPending: !!rp?.emailSentAt,
      // UUIDv7 ids order by time.
      readCovers: (messageId) => lastRead !== null && lastRead >= messageId,
      senderName: sender?.displayName ?? "Deleted user",
      projectTitle: project?.title ?? "your project",
    };
  }

  async markEmailSent(conversationId: string, recipientId: string, at: Date): Promise<void> {
    await this.db.readPosition.upsert({
      where: { conversationId_userId: { conversationId, userId: recipientId } },
      create: { conversationId, userId: recipientId, emailSentAt: at },
      update: { emailSentAt: at },
    });
  }
}
