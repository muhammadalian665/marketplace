import { Body, Controller, Delete, Get, Headers, Res, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type ObjectStorage, type RateLimiter } from "@ibm/platform";
import { ValidationError } from "@ibm/shared";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Conversations, type ConversationListItem } from "../application/conversations.js";
import type { ServerResponse } from "node:http";
import type { MessageRecord } from "../application/ports.js";
import type { ConversationStream, StreamEvent } from "../infrastructure/conversation-stream.js";

export const CONVERSATIONS = Symbol.for("ibm.messaging.Conversations");
export const CONVERSATION_STREAM = Symbol.for("ibm.messaging.ConversationStream");
export const ATTACHMENT_STORAGE = Symbol.for("ibm.messaging.AttachmentStorage");

const HEARTBEAT_MS = 25_000;
const sse = (e: StreamEvent) => `id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(messageJson(e.data))}\n\n`;

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), cursor: z.string().max(200).optional() }).strict();
const messagesQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(30), before: z.string().uuid().optional() }).strict();
const sendSchema = z.object({ body: z.string().max(5000).default(""), attachmentIds: z.array(z.string().uuid()).max(3).default([]) }).strict();
const readSchema = z.object({ messageId: z.string().uuid() }).strict();
const idempotencyKey = z.string().uuid();
const blockSchema = z.object({ authorId: z.string().uuid() }).strict();

export const messageJson = (m: MessageRecord) => ({ ...m, createdAt: m.createdAt.toISOString() });
const itemJson = (c: ConversationListItem) => ({
  ...c,
  lastMessage: c.lastMessage ? messageJson(c.lastMessage) : null,
  lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
});

/** Messaging API (SDD 5.1, UC-11): list conversations, page and send messages, private read position. */
@Controller()
@UseGuards(SessionGuard)
export class MessagingController {
  constructor(
    @Inject(CONVERSATIONS) private readonly conversations: Conversations,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(CONVERSATION_STREAM) private readonly stream: ConversationStream,
    @Inject(ATTACHMENT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** SDD 5.1: a 5-minute signed download link, for participants only (D-37). */
  @Get("attachments/:id/url")
  async attachmentUrl(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    const a = await this.conversations.attachmentKey(p, id);
    return { url: await this.storage.presignGet("attachments", a.key, a.fileName) };
  }

  /** Server-sent events: new messages in the caller's conversations; replays after Last-Event-ID (SDD 7.2, FR-MSG-03). */
  @Get("stream")
  async events(
    @CurrentPrincipal() p: Principal,
    @Headers("last-event-id") lastEventId: string | undefined,
    @Res() reply: { raw: ServerResponse; hijack(): void },
  ): Promise<void> {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no", connection: "keep-alive" });
    res.write("retry: 3000\n\n");
    const seen = new Set<string>();
    const write = (e: StreamEvent) => {
      if (seen.has(e.id)) return;
      seen.add(e.id);
      res.write(sse(e));
    };
    const unsubscribe = this.stream.subscribe(p.userId, write);
    const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), HEARTBEAT_MS);
    res.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
    if (lastEventId && idempotencyKey.safeParse(lastEventId).success) {
      for (const e of await this.stream.replay(p.userId, lastEventId)) write(e);
    }
  }

  @Get("conversations")
  async list(@CurrentPrincipal() p: Principal, @Query() query: unknown) {
    const q = parseInput(listQuery, query);
    const page = await this.conversations.list(p, q.limit, q.cursor ?? null);
    return { items: page.items.map(itemJson), nextCursor: page.nextCursor, unreadTotal: await this.conversations.unreadTotal(p) };
  }

  @Get("conversations/:id")
  get(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return this.conversations.get(p, id);
  }

  @Get("conversations/:id/messages")
  async messages(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Query() query: unknown) {
    const q = parseInput(messagesQuery, query);
    const page = await this.conversations.messages(p, id, q.limit, q.before ?? null);
    return { items: page.items.map(messageJson), nextCursor: page.nextCursor };
  }

  /** Idempotency-Key is required on message send (SDD 5.1). */
  @Post("conversations/:id/messages")
  @HttpCode(201)
  async send(
    @CurrentPrincipal() p: Principal,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    const k = idempotencyKey.safeParse(key);
    if (!k.success) throw new ValidationError([{ field: "Idempotency-Key", message: "Send a UUID Idempotency-Key header." }]);
    const input = parseInput(sendSchema, body);
    await this.limiter.enforce(`message:user:${p.userId}`, RATE_LIMITS.message);
    return messageJson(await this.conversations.send(p, id, input.body, k.data, input.attachmentIds));
  }

  @Put("conversations/:id/mute")
  @HttpCode(204)
  async mute(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    await this.conversations.mute(p, id, true);
  }

  @Delete("conversations/:id/mute")
  @HttpCode(204)
  async unmute(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    await this.conversations.mute(p, id, false);
  }

  @Get("blocks")
  async blocks(@CurrentPrincipal() p: Principal) {
    return { items: await this.conversations.blockedAuthors(p) };
  }

  @Post("blocks")
  @HttpCode(204)
  async block(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    await this.conversations.block(p, parseInput(blockSchema, body).authorId, true);
  }

  @Delete("blocks/:authorId")
  @HttpCode(204)
  async unblock(@CurrentPrincipal() p: Principal, @Param("authorId", ParseUUIDPipe) authorId: string) {
    await this.conversations.block(p, authorId, false);
  }

  @Put("conversations/:id/read-position")
  @HttpCode(204)
  async read(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { messageId } = parseInput(readSchema, body);
    await this.conversations.markRead(p, id, messageId);
  }
}
