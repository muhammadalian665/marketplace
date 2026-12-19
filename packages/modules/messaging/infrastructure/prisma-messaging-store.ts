import { Prisma, type PrismaClient } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { uuidv7, ValidationError } from "@ibm/shared";
import type { ConversationRecord, ConversationSummary, MessageRecord, MessagingStore, NewMessage } from "../application/ports.js";
import { MessagingEvents } from "../application/ports.js";

/** Channel the API instances LISTEN on to push new messages over SSE (SDD 7.2). */
export const CONVERSATION_CHANNEL = "conversation_events";

interface ConversationRow {
  id: string; candidacy_id: string; project_id: string; author_id: string; illustrator_id: string;
  read_only: boolean; author_may_follow_up: boolean; last_message_at: Date | null; created_at: Date;
  illustrator_has_written: boolean; blocked: boolean; project_title: string; project_status: string; candidacy_status: string; author_name: string; illustrator_name: string;
}

const conversationSql = Prisma.sql`
  SELECT c.id, c.candidacy_id, c.project_id, c.author_id, c.illustrator_id,
         (c.read_only OR p.moderation_status = 'HIDDEN') AS read_only, c.author_may_follow_up,
         c.last_message_at, c.created_at, p.title AS project_title, p.status::text AS project_status,
         cd.status::text AS candidacy_status,
         EXISTS (SELECT 1 FROM messages im WHERE im.conversation_id = c.id AND im.sender_id = c.illustrator_id) AS illustrator_has_written,
         EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = c.illustrator_id AND b.blocked_id = c.author_id) AS blocked, ua.display_name AS author_name, ui.display_name AS illustrator_name
  FROM conversations c
  JOIN projects p ON p.id = c.project_id
  JOIN candidacies cd ON cd.id = c.candidacy_id
  JOIN users ua ON ua.id = c.author_id
  JOIN users ui ON ui.id = c.illustrator_id`;

function toRecord(r: ConversationRow): ConversationRecord {
  return {
    id: r.id, candidacyId: r.candidacy_id, projectId: r.project_id, authorId: r.author_id, illustratorId: r.illustrator_id,
    readOnly: r.read_only, authorMayFollowUp: r.author_may_follow_up, candidacyStatus: r.candidacy_status, projectStatus: r.project_status, illustratorHasWritten: r.illustrator_has_written, blocked: r.blocked,
    projectTitle: r.project_title, authorName: r.author_name, illustratorName: r.illustrator_name,
  };
}

const messageSelect = {
  id: true, conversationId: true, senderId: true, body: true, createdAt: true,
  attachments: { select: { id: true, fileName: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.MessageSelect;

const encode = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`).toString("base64url");
function decode(cursor: string): { at: Date; id: string } | null {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const at = new Date(iso ?? "");
  return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
}

export class PrismaMessagingStore implements MessagingStore {
  constructor(private readonly db: PrismaClient) {}

  async getConversation(id: string): Promise<ConversationRecord | null> {
    const rows = await this.db.$queryRaw<ConversationRow[]>`${conversationSql} WHERE c.id = ${id}::uuid`;
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async listForUser(userId: string, limit: number, cursor: string | null): Promise<{ items: ConversationSummary[]; nextCursor: string | null }> {
    const after = cursor ? decode(cursor) : null;
    const page = after ? Prisma.sql`AND (COALESCE(x.last_message_at, x.created_at), x.id) < (${after.at}, ${after.id}::uuid)` : Prisma.empty;
    const list = await this.db.$queryRaw<(ConversationRow & { unread: bigint; activity: Date })[]>`
      SELECT q.*, (
        SELECT count(*) FROM messages m
        LEFT JOIN read_positions rp ON rp.conversation_id = q.id AND rp.user_id = ${userId}::uuid
        WHERE m.conversation_id = q.id AND m.sender_id <> ${userId}::uuid
          AND (rp.last_read_message_id IS NULL OR m.id > rp.last_read_message_id)
      ) AS unread
      FROM (
        SELECT x.*, COALESCE(x.last_message_at, x.created_at) AS activity FROM (
          ${conversationSql}
          WHERE (c.author_id = ${userId}::uuid OR c.illustrator_id = ${userId}::uuid)
        ) x
        WHERE true ${page}
        ORDER BY activity DESC, x.id DESC
        LIMIT ${limit + 1}
      ) q
      ORDER BY q.activity DESC, q.id DESC`;
    const pageRows = list.slice(0, limit);
    const ids = pageRows.map((r) => r.id);
    const last = ids.length
      ? await this.db.$queryRaw<{ id: string; conversation_id: string; sender_id: string; body: string; created_at: Date }[]>`
          SELECT DISTINCT ON (conversation_id) id, conversation_id, sender_id, body, created_at FROM messages
          WHERE conversation_id = ANY(${ids}::uuid[]) ORDER BY conversation_id, id DESC`
      : [];
    const byConversation = new Map(last.map((m) => [m.conversation_id, { id: m.id, conversationId: m.conversation_id, senderId: m.sender_id, body: m.body, createdAt: m.created_at, attachments: [] }]));
    const items = pageRows.map((r) => ({
      ...toRecord(r),
      lastMessage: byConversation.get(r.id) ?? null,
      lastMessageAt: r.last_message_at,
      unreadCount: Number(r.unread),
    }));
    const tail = pageRows[pageRows.length - 1];
    return { items, nextCursor: list.length > limit && tail ? encode(tail.activity, tail.id) : null };
  }

  async listMessages(conversationId: string, limit: number, before: string | null): Promise<MessageRecord[]> {
    // UUIDv7 ids sort by creation time, so the id alone orders and pages the conversation.
    return this.db.message.findMany({
      where: { conversationId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: "desc" },
      take: limit,
      select: messageSelect,
    });
  }

  async append(m: NewMessage): Promise<MessageRecord> {
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.message.create({
          data: { id: m.id, conversationId: m.conversationId, senderId: m.senderId, body: m.body, idempotencyKey: m.idempotencyKey, createdAt: m.createdAt },
        });
        if (m.attachmentIds.length) {
          // Only the sender's own, screened, unused attachment images (D-37).
          const media = await tx.mediaAsset.findMany({
            where: { id: { in: m.attachmentIds }, ownerId: m.senderId, purpose: "ATTACHMENT", status: "APPROVED", attachments: { none: {} } },
            select: { id: true },
          });
          if (media.length !== m.attachmentIds.length)
            throw new ValidationError([{ field: "attachmentIds", message: "Each attachment must be one of your screened images." }]);
          await tx.messageAttachment.createMany({ data: media.map((x, i) => ({ id: uuidv7(), messageId: m.id, mediaAssetId: x.id, fileName: `image-${i + 1}.webp` })) });
        }
        const saved = await tx.message.findUniqueOrThrow({ where: { id: m.id }, select: messageSelect });
        const c = await tx.conversation.update({
          where: { id: m.conversationId },
          data: { lastMessageAt: m.createdAt, authorMayFollowUp: m.authorMayFollowUp, version: { increment: 1 } },
          select: { authorId: true, illustratorId: true },
        });
        const recipientId = m.senderParty === "AUTHOR" ? c.illustratorId : c.authorId;
        await writeOutbox(tx, [{
          type: MessagingEvents.MessageSent,
          aggregateType: "conversation",
          aggregateId: m.conversationId,
          payload: { conversationId: m.conversationId, messageId: m.id, senderId: m.senderId, recipientId },
          occurredAt: m.createdAt,
        }]);
        // Delivered on commit to every API instance listening (SDD 7.2).
        await tx.$executeRaw`SELECT pg_notify(${CONVERSATION_CHANNEL}, ${`${m.conversationId}:${m.id}`})`;
        return saved;
      });
    } catch (e) {
      // A retried send with the same Idempotency-Key returns the first message (NFR-MSG-01).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const first = await this.db.message.findUnique({
          where: { senderId_idempotencyKey: { senderId: m.senderId, idempotencyKey: m.idempotencyKey } },
          select: messageSelect,
        });
        if (first) return first;
      }
      throw e;
    }
  }

  async markRead(conversationId: string, userId: string, messageId: string, at: Date): Promise<boolean> {
    const found = await this.db.message.count({ where: { id: messageId, conversationId } });
    if (!found) return false;
    // Forward only; reading also ends the unread-email cycle (D-53, D-70).
    await this.db.$executeRaw`
      INSERT INTO read_positions (conversation_id, user_id, last_read_message_id, last_read_at, email_sent_at, updated_at)
      VALUES (${conversationId}::uuid, ${userId}::uuid, ${messageId}::uuid, ${at}, NULL, now())
      ON CONFLICT (conversation_id, user_id) DO UPDATE
        SET last_read_message_id = EXCLUDED.last_read_message_id, last_read_at = EXCLUDED.last_read_at, email_sent_at = NULL, updated_at = now()
        WHERE read_positions.last_read_message_id IS NULL OR read_positions.last_read_message_id < EXCLUDED.last_read_message_id`;
    return true;
  }

  async unreadTotal(userId: string): Promise<number> {
    const [r] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      LEFT JOIN read_positions rp ON rp.conversation_id = c.id AND rp.user_id = ${userId}::uuid
      WHERE (c.author_id = ${userId}::uuid OR c.illustrator_id = ${userId}::uuid) AND m.sender_id <> ${userId}::uuid
        AND (rp.last_read_message_id IS NULL OR m.id > rp.last_read_message_id)`;
    return Number(r?.n ?? 0);
  }

  async attachmentKeyFor(userId: string, attachmentId: string): Promise<{ key: string; fileName: string } | null> {
    const a = await this.db.messageAttachment.findFirst({
      where: { id: attachmentId, message: { conversation: { OR: [{ authorId: userId }, { illustratorId: userId }] } } },
      select: { fileName: true, mediaAsset: { select: { status: true, variants: { where: { kind: "PUBLIC_1600" }, select: { storageKey: true } } } } },
    });
    const key = a?.mediaAsset.status === "APPROVED" ? a.mediaAsset.variants[0]?.storageKey : undefined;
    return a && key ? { key, fileName: a.fileName } : null;
  }

  async isMuted(conversationId: string, userId: string): Promise<boolean> {
    return (await this.db.conversationMute.count({ where: { conversationId, userId } })) > 0;
  }

  async setMuted(conversationId: string, userId: string, muted: boolean): Promise<void> {
    if (muted)
      await this.db.conversationMute.upsert({ where: { conversationId_userId: { conversationId, userId } }, create: { conversationId, userId }, update: {} });
    else await this.db.conversationMute.deleteMany({ where: { conversationId, userId } });
  }

  async block(illustratorId: string, authorId: string): Promise<void> {
    await this.db.block.upsert({ where: { blockerId_blockedId: { blockerId: illustratorId, blockedId: authorId } }, create: { blockerId: illustratorId, blockedId: authorId }, update: {} });
  }

  async unblock(illustratorId: string, authorId: string): Promise<void> {
    await this.db.block.deleteMany({ where: { blockerId: illustratorId, blockedId: authorId } });
  }

  async roleOf(userId: string): Promise<string | null> {
    return (await this.db.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role ?? null;
  }

  async blockedAuthors(illustratorId: string): Promise<{ userId: string; name: string }[]> {
    const rows = await this.db.block.findMany({ where: { blockerId: illustratorId }, orderBy: { createdAt: "desc" }, select: { blockedId: true } });
    const users = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.blockedId) } }, select: { id: true, displayName: true } });
    return rows.map((r) => ({ userId: r.blockedId, name: users.find((u) => u.id === r.blockedId)?.displayName ?? "Deleted user" }));
  }
}
