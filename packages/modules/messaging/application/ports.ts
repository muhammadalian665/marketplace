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
}

export const MessagingEvents = { MessageSent: "MessageSent" } as const;
