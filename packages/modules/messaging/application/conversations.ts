import { NotFoundError, uuidv7, type Clock } from "@ibm/shared";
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
    canSend: !readOnly && !awaitingAuthor,
    candidacyStatus: c.candidacyStatus,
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

  async get(caller: Caller, id: string): Promise<ConversationView> {
    const { c, me } = await this.participant(caller, id);
    return view(c, me);
  }

  async messages(caller: Caller, id: string, limit: number, before: string | null): Promise<{ items: MessageRecord[]; nextCursor: string | null }> {
    await this.participant(caller, id);
    const rows = await this.store.listMessages(id, limit + 1, before);
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.id : null };
  }

  async send(caller: Caller, id: string, body: string, idempotencyKey: string): Promise<MessageRecord> {
    const { c, me } = await this.participant(caller, id);
    const checked = checkSend(c, me, body);
    return this.store.append({
      id: uuidv7(),
      conversationId: id,
      senderId: caller.userId,
      senderParty: me,
      body: checked.body,
      idempotencyKey,
      createdAt: this.clock.now(),
      authorMayFollowUp: checked.authorMayFollowUp,
    });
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
