import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { AdminGuard, CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import type { MediaReview } from "../infrastructure/media-review.js";

export const MEDIA_REVIEW = Symbol.for("ibm.media.MediaReview");

const decisionSchema = z.object({ decision: z.enum(["APPROVE", "REJECT"]), reason: z.string().max(2000).nullable().optional() }).strict();

/** /admin/media: uncertain screening results wait here for a person (FR-MOD-02, D-36). */
@Controller("admin/media")
@UseGuards(SessionGuard, AdminGuard)
export class MediaReviewController {
  constructor(@Inject(MEDIA_REVIEW) private readonly review: MediaReview) {}

  @Get()
  async list() {
    return { items: (await this.review.list()).map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })) };
  }

  @Post(":id/decision")
  @HttpCode(200)
  async decide(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parseInput(decisionSchema, body);
    return { id, status: await this.review.decide(p.userId, id, b.decision === "APPROVE", b.reason ?? null) };
  }
}
