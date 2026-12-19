import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { AdminGuard, CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { ReviewQueue } from "../application/review-queue.js";

export const REVIEW_QUEUE = Symbol.for("ibm.profiles.ReviewQueue");

const decisionSchema = z.object({ decision: z.enum(["APPROVE", "REJECT"]), reason: z.string().trim().max(2000).nullable().optional() }).strict();

/** SDD 5.1 /admin/review-queue: administrators with MFA only; every decision is audited. */
@Controller("admin/review-queue")
@UseGuards(SessionGuard, AdminGuard)
export class ReviewQueueController {
  constructor(@Inject(REVIEW_QUEUE) private readonly queue: ReviewQueue) {}

  @Get()
  async list() {
    return { items: (await this.queue.list()).map((p) => ({ ...p, submittedAt: p.submittedAt.toISOString() })) };
  }

  @Post(":userId/decision")
  @HttpCode(200)
  async decide(@CurrentPrincipal() p: Principal, @Param("userId", ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const b = parseInput(decisionSchema, body);
    const s = await this.queue.decide(p.userId, userId, b.decision, b.reason ?? null);
    return { userId, reviewStatus: s.reviewStatus, rejectionReason: s.rejectionReason };
  }
}
