import type { ConversationState, Party } from "../domain/conversation.js";

export interface ConversationRecord extends ConversationState {
  projectTitle: string;
  authorName: string;
  illustratorName: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: Date;
  attachments: { id: string; fileName: string }[];
}

export interface ConversationSummary extends ConversationRecord {
  lastMessage: MessageRecord | null;
  lastMessageAt: Date | null;
  unreadCount: number;
}

export interface NewMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderParty: Party;
  body: string;
  idempotencyKey: string;
  createdAt: Date;
  authorMayFollowUp: boolean;
  /** Media ids: the sender's own screened ATTACHMENT images (D-37). */
  attachmentIds: string[];
}

export interface MessagingStore {
  getConversation(id: string): Promise<ConversationRecord | null>;
  /** Newest activity first; cursor is opaque to callers. */
  listForUser(userId: string, limit: number, cursor: string | null): Promise<{ items: ConversationSummary[]; nextCursor: string | null }>;
  /** Newest first; `before` is a message id. */
  listMessages(conversationId: string, limit: number, before: string | null): Promise<MessageRecord[]>;
  /** Saves the message, the follow-up flag and a MessageSent outbox event; a repeated idempotency key returns the first message. */
  append(m: NewMessage): Promise<MessageRecord>;
  /** Moves the reader's private position forward only (D-53). */
  markRead(conversationId: string, userId: string, messageId: string, at: Date): Promise<boolean>;
  unreadTotal(userId: string): Promise<number>;
  isMuted(conversationId: string, userId: string): Promise<boolean>;
  /** The private storage key of an attachment, if this user takes part in its conversation. */
  attachmentKeyFor(userId: string, attachmentId: string): Promise<{ key: string; fileName: string } | null>;
  setMuted(conversationId: string, userId: string, muted: boolean): Promise<void>;
  /** Only illustrators block, and only authors are blocked (D-21). */
  block(illustratorId: string, authorId: string): Promise<void>;
  unblock(illustratorId: string, authorId: string): Promise<void>;
  roleOf(userId: string): Promise<string | null>;
  blockedAuthors(illustratorId: string): Promise<{ userId: string; name: string }[]>;
}

export const MessagingEvents = { MessageSent: "MessageSent" } as const;
