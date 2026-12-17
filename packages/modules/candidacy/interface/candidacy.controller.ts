import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Candidacies, type CandidateView, type MyCandidacyView } from "../application/candidacies.js";

export const CANDIDACIES = Symbol.for("ibm.candidacy.Candidacies");

const STATUSES = [
  "AWAITING_RESPONSE", "CONSIDERING", "SELECTED", "DECLINED_BY_ILLUSTRATOR", "REJECTED_BY_AUTHOR", "WITHDRAWN_BY_ILLUSTRATOR",
  "CLOSED_WITHOUT_RESPONSE", "CLOSED_BY_SELECTION", "CLOSED_BY_PROJECT", "CLOSED_BY_MODERATION", "SELECTION_CANCELLED",
] as const;

const applySchema = z.object({ message: z.string().max(5000).nullable().optional() }).strict();
const mineQuery = z.object({ status: z.enum(STATUSES).optional() }).strict();

const candidateJson = (c: CandidateView) => ({ ...c, createdAt: c.createdAt.toISOString() });
const mineJson = (c: MyCandidacyView) => ({ ...c, createdAt: c.createdAt.toISOString() });

/** Candidacy API (SDD 5.1): apply, list, decline and withdraw (FR-CAND-01, 08, 09, 11). */
@Controller()
@UseGuards(SessionGuard)
export class CandidacyController {
  constructor(
    @Inject(CANDIDACIES) private readonly candidacies: Candidacies,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}

  @Post("projects/:id/applications")
  @HttpCode(201)
  async apply(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) projectId: string, @Body() body: unknown) {
    const { message } = parseInput(applySchema, body ?? {});
    await this.limiter.enforce(`application:illustrator:${p.userId}`, RATE_LIMITS.application);
    return mineJson(await this.candidacies.apply(p, projectId, message ?? null));
  }

  @Get("projects/:id/candidacies")
  async forProject(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) projectId: string) {
    return { items: (await this.candidacies.listForProject(p, projectId)).map(candidateJson) };
  }

  @Get("me/candidacies")
  async mine(@CurrentPrincipal() p: Principal, @Query() query: unknown) {
    const { status } = parseInput(mineQuery, query);
    return { items: (await this.candidacies.listMine(p, status)).map(mineJson) };
  }

  @Post("candidacies/:id/rejection")
  @HttpCode(200)
  async reject(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { id, status: await this.candidacies.reject(p, id) };
  }

  @Post("candidacies/:id/withdrawal")
  @HttpCode(200)
  async withdraw(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { id, status: await this.candidacies.withdraw(p, id) };
  }
}
