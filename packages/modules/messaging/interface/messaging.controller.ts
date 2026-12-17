import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { ValidationError } from "@ibm/shared";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Conversations, type ConversationListItem } from "../application/conversations.js";
import type { MessageRecord } from "../application/ports.js";

export const CONVERSATIONS = Symbol.for("ibm.messaging.Conversations");

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), cursor: z.string().max(200).optional() }).strict();
const messagesQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(30), before: z.string().uuid().optional() }).strict();
const sendSchema = z.object({ body: z.string().max(5000) }).strict();
const readSchema = z.object({ messageId: z.string().uuid() }).strict();
const idempotencyKey = z.string().uuid();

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
  ) {}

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
    return messageJson(await this.conversations.send(p, id, input.body, k.data));
  }

  @Put("conversations/:id/read-position")
  @HttpCode(204)
  async read(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { messageId } = parseInput(readSchema, body);
    await this.conversations.markRead(p, id, messageId);
  }
}
