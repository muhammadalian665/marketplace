import type { PreferenceCategory } from "../domain/matrix.js";

export interface EventContext {
  projectId: string;
  projectTitle: string;
  authorId: string;
  authorName: string;
  illustratorId: string;
  illustratorName: string;
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  link: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface EmailJob {
  /** event id + recipient: a redelivered event never sends twice. */
  key: string;
  userId: string;
  template: string;
  category: PreferenceCategory | null;
  subject: string;
  text: string;
}

export interface Recipient {
  email: string;
  displayName: string;
  status: string;
}

export interface NotificationStore {
  /** SDD 10.2: blocked authors generate no emails to the illustrator who blocked them. */
  isBlocked(illustratorId: string, authorId: string): Promise<boolean>;
  /** Candidacies still in the running for a project (AWAITING_RESPONSE, CONSIDERING, SELECTED). */
  activeCandidacies(projectId: string): Promise<string[]>;
  context(payload: Record<string, unknown>): Promise<EventContext | null>;
  /** Idempotent per (event, user). */
  insert(n: { id: string; userId: string; eventId: string; type: string; title: string; link: string }): Promise<void>;
  list(userId: string, limit: number): Promise<NotificationRecord[]>;
  unreadCount(userId: string): Promise<number>;
  markAllRead(userId: string, at: Date): Promise<void>;
  preferences(userId: string): Promise<Partial<Record<PreferenceCategory, boolean>>>;
  setPreference(userId: string, category: PreferenceCategory, emailOn: boolean): Promise<void>;
  recipient(userId: string): Promise<Recipient | null>;
  /** Claims the delivery row; false if this key was already sent or suppressed. */
  claimDelivery(job: EmailJob): Promise<boolean>;
  finishDelivery(key: string, outcome: { status: "SENT" | "SUPPRESSED" | "FAILED"; providerMessageId?: string; error?: string; at: Date }): Promise<void>;
}

export interface EmailSender {
  send(m: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<string>;
}
