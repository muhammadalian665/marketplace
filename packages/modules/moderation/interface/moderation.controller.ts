import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, type RateLimiter } from "@ibm/platform";
import { AdminGuard, CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Moderation, REPORT_REASONS, type ReportRecord } from "../application/moderation.js";

export const MODERATION = Symbol.for("ibm.moderation.Moderation");

const reportSchema = z.object({
  targetType: z.enum(["PROFILE", "PROJECT", "IMAGE", "MESSAGE"]),
  targetId: z.string().uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().max(2000).nullable().optional(),
}).strict();
const listQuery = z.object({ status: z.enum(["OPEN", "IN_REVIEW", "ACTIONED", "DISMISSED"]).optional() }).strict();
const resolveSchema = z.object({ status: z.enum(["ACTIONED", "DISMISSED"]), outcome: z.string().max(2000) }).strict();
const projectSchema = z.object({ action: z.enum(["HIDE", "RESTORE"]), reason: z.string().max(2000), reportId: z.string().uuid().nullable().optional() }).strict();
const suspendSchema = z.object({ suspended: z.boolean(), reason: z.string().max(2000), reportId: z.string().uuid().nullable().optional() }).strict();

const reportJson = (r: ReportRecord) => ({ ...r, createdAt: r.createdAt.toISOString() });

/** POST /reports (FR-MOD-03, FR-MSG-08). */
@Controller("reports")
@UseGuards(SessionGuard)
export class ReportsController {
  constructor(@Inject(MODERATION) private readonly moderation: Moderation, @Inject(RATE_LIMITER) private readonly limiter: RateLimiter) {}

  @Post()
  @HttpCode(201)
  async report(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    const b = parseInput(reportSchema, body);
    await this.limiter.enforce(`report:user:${p.userId}`, { limit: 20, windowSeconds: 86_400 });
    return this.moderation.report(p.userId, { ...b, details: b.details ?? null });
  }
}

/** /admin/reports, /admin/projects/{id}/moderation, /admin/users/{id}/suspension: administrators with MFA, all audited. */
@Controller("admin")
@UseGuards(SessionGuard, AdminGuard)
export class ModerationAdminController {
  constructor(@Inject(MODERATION) private readonly moderation: Moderation) {}

  @Get("reports")
  async list(@Query() query: unknown) {
    const q = parseInput(listQuery, query);
    return { items: (await this.moderation.listReports(q.status ?? null)).map(reportJson) };
  }

  @Post("reports/:id/resolution")
  @HttpCode(204)
  async resolve(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parseInput(resolveSchema, body);
    await this.moderation.resolve(p.userId, id, b.status, b.outcome);
  }

  /** FR-MOD-05: a conversation opens to administrators only through a report; every read is audited. */
  @Get("reports/:id/conversation")
  async conversation(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { items: (await this.moderation.reportedConversation(p.userId, id)).map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })) };
  }

  @Post("projects/:id/moderation")
  @HttpCode(204)
  async project(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parseInput(projectSchema, body);
    await this.moderation.moderateProject(p.userId, id, b.action, b.reason, b.reportId ?? null);
  }

  @Post("users/:id/suspension")
  @HttpCode(204)
  async suspend(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parseInput(suspendSchema, body);
    await this.moderation.suspend(p.userId, id, b.suspended, b.reason, b.reportId ?? null);
  }
}
