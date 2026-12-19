import type { EmailJob } from "./ports.js";

export const MESSAGE_EMAIL_DELAY_SECONDS = 15 * 60;

export interface MessageEmailState {
  muted: boolean;
  /** An email for this conversation went out and the recipient has not read since (D-70). */
  emailPending: boolean;
  readCovers: (messageId: string) => boolean;
  senderName: string;
  projectTitle: string;
}

export interface MessageEmailStore {
  state(conversationId: string, recipientId: string): Promise<MessageEmailState | null>;
  markEmailSent(conversationId: string, recipientId: string, at: Date): Promise<void>;
}

/**
 * D-70, FR-NOTIF-02: wait 15 minutes after a message leaves a conversation unread; if it is still
 * unread, send one email and no more until the recipient reads. Muted conversations send none.
 */
export class MessageEmailRule {
  constructor(private readonly store: MessageEmailStore, private readonly webUrl: string) {}

  async shouldSchedule(conversationId: string, recipientId: string): Promise<boolean> {
    const s = await this.store.state(conversationId, recipientId);
    return !!s && !s.muted && !s.emailPending;
  }

  async check(conversationId: string, recipientId: string, messageId: string): Promise<EmailJob | null> {
    const s = await this.store.state(conversationId, recipientId);
    if (!s || s.muted || s.emailPending || s.readCovers(messageId)) return null;
    const subject = `New message from ${s.senderName} about “${s.projectTitle}”`;
    return {
      key: `message:${conversationId}:${recipientId}:${messageId}`,
      userId: recipientId,
      template: "MessageUnread",
      category: "message_emails",
      subject,
      text: `${subject}.\n\nRead and reply: ${this.webUrl}/messages/${conversationId}\n\nYou can mute this conversation or switch off message emails in your account settings.`,
    };
  }

  markSent(conversationId: string, recipientId: string, at: Date): Promise<void> {
    return this.store.markEmailSent(conversationId, recipientId, at);
  }
}
