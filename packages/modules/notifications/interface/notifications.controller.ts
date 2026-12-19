import { Body, Controller, Get, HttpCode, Inject, Post, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Notifications } from "../application/notifications.js";

export const NOTIFICATIONS = Symbol.for("ibm.notifications.Notifications");

const prefsSchema = z
  .object({ candidacy_updates: z.boolean(), message_emails: z.boolean(), digests: z.boolean(), marketing: z.boolean() })
  .partial()
  .strict();

/** SDD 5.1: in-app notifications and email preferences. */
@Controller("me")
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(@Inject(NOTIFICATIONS) private readonly notifications: Notifications) {}

  @Get("notifications")
  async list(@CurrentPrincipal() p: Principal) {
    const r = await this.notifications.list(p.userId);
    return { unread: r.unread, items: r.items.map((n) => ({ ...n, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })) };
  }

  @Post("notifications/read")
  @HttpCode(204)
  async readAll(@CurrentPrincipal() p: Principal) {
    await this.notifications.markAllRead(p.userId);
  }

  @Get("notification-preferences")
  preferences(@CurrentPrincipal() p: Principal) {
    return this.notifications.preferences(p.userId);
  }

  @Put("notification-preferences")
  update(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.notifications.update(p.userId, parseInput(prefsSchema, body));
  }
}
