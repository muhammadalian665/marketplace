import { ForbiddenError, NotFoundError, ValidationError, uuidv7, type Clock } from "@ibm/shared";
import { checkSend, isReadOnly, partyOf, type Party } from "../domain/conversation.js";
import type { ConversationRecord, ConversationSummary, MessageRecord, MessagingStore } from "./ports.js";

export interface Caller { userId: string }

export interface ConversationView {
  id: string;
  candidacyId: string;
  projectId: string;
  projectTitle: string;
  me: Party;
  otherParty: { userId: string; name: string };
  readOnly: boolean;
  /** False while an author waits for an invitee to answer (D-20). */
  canSend: boolean;
  candidacyStatus: string;
  /** The illustrator blocked the author (D-21). */
  blocked: boolean;
}

export interface ConversationListItem extends ConversationView {
  lastMessage: MessageRecord | null;
  lastMessageAt: Date | null;
  unreadCount: number;
}

function view(c: ConversationRecord, me: Party): ConversationView {
  const readOnly = isReadOnly(c);
  const awaitingAuthor = me === "AUTHOR" && c.candidacyStatus === "AWAITING_RESPONSE" && !c.authorMayFollowUp;
  return {
    id: c.id,
    candidacyId: c.candidacyId,
    projectId: c.projectId,
    projectTitle: c.projectTitle,
    me,
    otherParty: me === "AUTHOR" ? { userId: c.illustratorId, name: c.illustratorName } : { userId: c.authorId, name: c.authorName },
    readOnly,
    canSend: !readOnly && !awaitingAuthor && !c.blocked,
    candidacyStatus: c.candidacyStatus,
    blocked: c.blocked,
  };
}

/** Conversations between an author and an illustrator about one project (UC-11, FR-MSG-01 to 06). */
export class Conversations {
  constructor(private readonly store: MessagingStore, private readonly clock: Clock) {}

  private async participant(caller: Caller, id: string): Promise<{ c: ConversationRecord; me: Party }> {
    const c = await this.store.getConversation(id);
    const me = c ? partyOf(c, caller.userId) : null;
    // Non-participants learn nothing about the conversation (SDD 12).
    if (!c || !me) throw new NotFoundError("Conversation");
    return { c, me };
  }

  async list(caller: Caller, limit: number, cursor: string | null): Promise<{ items: ConversationListItem[]; nextCursor: string | null }> {
    const page = await this.store.listForUser(caller.userId, limit, cursor);
    return {
      items: page.items.map((s: ConversationSummary) => ({
        ...view(s, partyOf(s, caller.userId) as Party),
        lastMessage: s.lastMessage,
        lastMessageAt: s.lastMessageAt,
        unreadCount: s.unreadCount,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async get(caller: Caller, id: string): Promise<ConversationView & { muted: boolean }> {
    const { c, me } = await this.participant(caller, id);
    return { ...view(c, me), muted: await this.store.isMuted(id, caller.userId) };
  }

  /** FR-MSG-07: a muted conversation sends its participant no message emails (D-70). */
  async mute(caller: Caller, id: string, muted: boolean): Promise<void> {
    await this.participant(caller, id);
    await this.store.setMuted(id, caller.userId, muted);
  }

  /** FR-MSG-07, D-21: an illustrator blocks an author; it also stops that author's invitations. */
  async block(caller: Caller & { role: string }, authorId: string, blocked: boolean): Promise<void> {
    if (caller.role !== "ILLUSTRATOR") throw new ForbiddenError("Only illustrators can block authors.");
    if (blocked) {
      if ((await this.store.roleOf(authorId)) !== "AUTHOR") throw new ValidationError([{ field: "authorId", message: "Only authors can be blocked." }]);
      await this.store.block(caller.userId, authorId);
    } else await this.store.unblock(caller.userId, authorId);
  }

  blockedAuthors(caller: Caller): Promise<{ userId: string; name: string }[]> {
    return this.store.blockedAuthors(caller.userId);
  }

  async messages(caller: Caller, id: string, limit: number, before: string | null): Promise<{ items: MessageRecord[]; nextCursor: string | null }> {
    await this.participant(caller, id);
    const rows = await this.store.listMessages(id, limit + 1, before);
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.id : null };
  }

  async send(caller: Caller, id: string, body: string, idempotencyKey: string, attachmentIds: string[] = []): Promise<MessageRecord> {
    const { c, me } = await this.participant(caller, id);
    const checked = checkSend(c, me, body, new Set(attachmentIds).size);
    return this.store.append({
      id: uuidv7(),
      conversationId: id,
      senderId: caller.userId,
      senderParty: me,
      body: checked.body,
      idempotencyKey,
      createdAt: this.clock.now(),
      authorMayFollowUp: checked.authorMayFollowUp,
      attachmentIds: [...new Set(attachmentIds)],
    });
  }

  /** GET /attachments/{id}/url: participants only (D-37). */
  async attachmentKey(caller: Caller, attachmentId: string): Promise<{ key: string; fileName: string }> {
    const a = await this.store.attachmentKeyFor(caller.userId, attachmentId);
    if (!a) throw new NotFoundError("Attachment");
    return a;
  }

  /** PUT read-position: private to the reader, never moves backwards (D-53, FR-MSG-06). */
  async markRead(caller: Caller, id: string, messageId: string): Promise<void> {
    await this.participant(caller, id);
    const ok = await this.store.markRead(id, caller.userId, messageId, this.clock.now());
    if (!ok) throw new NotFoundError("Message");
  }

  unreadTotal(caller: Caller): Promise<number> {
    return this.store.unreadTotal(caller.userId);
  }
}
