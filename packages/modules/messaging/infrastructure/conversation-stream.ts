import { Client } from "pg";
import type { PrismaClient } from "@ibm/db";
import type { MessageRecord } from "../application/ports.js";
import { CONVERSATION_CHANNEL } from "./prisma-messaging-store.js";

export interface StreamEvent {
  id: string;
  type: "message.created";
  data: MessageRecord;
}

type Listener = (e: StreamEvent) => void;

const REPLAY_LIMIT = 200;

/**
 * Fans out new messages to the browsers connected to this API instance (SDD 7.2, ADR SSE):
 * every instance LISTENs on one channel; a notification is reloaded from the database and
 * sent only to the conversation's two participants. Reconnects replay from Last-Event-ID.
 */
export class ConversationStream {
  private client: Client | null = null;
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(private readonly db: PrismaClient, private readonly databaseUrl: string) {}

  async start(): Promise<void> {
    const client = new Client({ connectionString: this.databaseUrl });
    client.on("notification", (n) => {
      if (n.channel === CONVERSATION_CHANNEL && n.payload) void this.deliver(n.payload);
    });
    // A dropped connection is reopened; clients recover missed messages through Last-Event-ID.
    client.on("error", () => {
      this.client = null;
      setTimeout(() => void this.start().catch(() => undefined), 1000).unref();
    });
    await client.connect();
    await client.query(`LISTEN ${CONVERSATION_CHANNEL}`);
    this.client = client;
  }

  async stop(): Promise<void> {
    const c = this.client;
    this.client = null;
    await c?.end().catch(() => undefined);
  }

  subscribe(userId: string, listener: Listener): () => void {
    const set = this.listeners.get(userId) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(userId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(userId);
    };
  }

  /** Messages in the user's conversations after the last event they saw, oldest first. */
  async replay(userId: string, lastEventId: string): Promise<StreamEvent[]> {
    const rows = await this.db.message.findMany({
      where: { id: { gt: lastEventId }, conversation: { OR: [{ authorId: userId }, { illustratorId: userId }] } },
      orderBy: { id: "asc" },
      take: REPLAY_LIMIT,
      select: { id: true, conversationId: true, senderId: true, body: true, createdAt: true, attachments: { select: { id: true, fileName: true } } },
    });
    return rows.map((m) => ({ id: m.id, type: "message.created", data: m }));
  }

  private async deliver(payload: string): Promise<void> {
    const [, messageId] = payload.split(":");
    if (!messageId) return;
    const m = await this.db.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true, senderId: true, body: true, createdAt: true, attachments: { select: { id: true, fileName: true } }, conversation: { select: { authorId: true, illustratorId: true } } },
    });
    if (!m) return;
    const { conversation, ...data } = m;
    const event: StreamEvent = { id: m.id, type: "message.created", data };
    for (const userId of [conversation.authorId, conversation.illustratorId]) {
      for (const l of this.listeners.get(userId) ?? []) l(event);
    }
  }
}
