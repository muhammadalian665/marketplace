import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Candidacies, type CandidateView, type MyCandidacyView } from "../application/candidacies.js";
import { Selections } from "../application/selections.js";
import { CloseProject } from "../application/close-project.js";

export const CANDIDACIES = Symbol.for("ibm.candidacy.Candidacies");
export const SELECTIONS = Symbol.for("ibm.candidacy.Selections");
export const CLOSE_PROJECT = Symbol.for("ibm.candidacy.CloseProject");

const closeSchema = z.object({ reason: z.enum(["COMPLETED", "CLOSED_WITHOUT_MATCH"]) }).strict();

const STATUSES = [
  "AWAITING_RESPONSE", "CONSIDERING", "SELECTED", "DECLINED_BY_ILLUSTRATOR", "REJECTED_BY_AUTHOR", "WITHDRAWN_BY_ILLUSTRATOR",
  "CLOSED_WITHOUT_RESPONSE", "CLOSED_BY_SELECTION", "CLOSED_BY_PROJECT", "CLOSED_BY_MODERATION", "SELECTION_CANCELLED",
] as const;

const applySchema = z.object({ message: z.string().max(5000).nullable().optional() }).strict();
const mineQuery = z.object({ status: z.enum(STATUSES).optional() }).strict();

const inviteSchema = z.object({ illustratorId: z.string().uuid(), message: z.string().max(5000).nullable().optional() }).strict();

const invitationJson = (i: { id: string; expiresAt: Date } | null) => (i ? { id: i.id, expiresAt: i.expiresAt.toISOString() } : null);
const candidateJson = (c: CandidateView) => ({ ...c, createdAt: c.createdAt.toISOString(), pendingInvitation: invitationJson(c.pendingInvitation) });
const mineJson = (c: MyCandidacyView) => ({ ...c, createdAt: c.createdAt.toISOString(), pendingInvitation: invitationJson(c.pendingInvitation) });

/** Candidacy API (SDD 5.1): apply, list, decline and withdraw (FR-CAND-01, 08, 09, 11). */
@Controller()
@UseGuards(SessionGuard)
export class CandidacyController {
  constructor(
    @Inject(CANDIDACIES) private readonly candidacies: Candidacies,
    @Inject(SELECTIONS) private readonly selections: Selections,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(CLOSE_PROJECT) private readonly closer: CloseProject,
  ) {}

  /** FR-PROJ-05: close with a reason; open candidacies close and conversations become read-only. */
  @Post("projects/:id/closure")
  @HttpCode(200)
  close(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) projectId: string, @Body() body: unknown) {
    return this.closer.close(p, projectId, parseInput(closeSchema, body).reason);
  }

  @Post("projects/:id/applications")
  @HttpCode(201)
  async apply(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) projectId: string, @Body() body: unknown) {
    const { message } = parseInput(applySchema, body ?? {});
    await this.limiter.enforce(`application:illustrator:${p.userId}`, RATE_LIMITS.application);
    return mineJson(await this.candidacies.apply(p, projectId, message ?? null));
  }

  /** FR-CAND-02: invite an approved illustrator; rate limited per author and per project. */
  @Post("projects/:id/invitations")
  @HttpCode(201)
  async invite(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) projectId: string, @Body() body: unknown) {
    const { illustratorId, message } = parseInput(inviteSchema, body);
    await this.limiter.enforce(`invitation:author:${p.userId}`, RATE_LIMITS.invitationAuthor);
    await this.limiter.enforce(`invitation:project:${projectId}`, RATE_LIMITS.invitationProject);
    return candidateJson(await this.candidacies.invite(p, projectId, illustratorId, message ?? null));
  }

  /** FR-CAND-03: the invitee accepts or declines. */
  @Post("invitations/:id/acceptance")
  @HttpCode(200)
  async accept(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { id, status: await this.candidacies.respond(p, id, "accept") };
  }

  @Post("invitations/:id/decline")
  @HttpCode(200)
  async decline(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { id, status: await this.candidacies.respond(p, id, "decline") };
  }

  /** FR-CAND-04: the author revokes a pending invitation. */
  @Delete("invitations/:id")
  @HttpCode(200)
  async revoke(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { id, status: await this.candidacies.revoke(p, id) };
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

  /** UC-07: the author chooses this illustrator; every other active candidacy closes (FR-CAND-07). */
  @Post("candidacies/:id/selection")
  @HttpCode(200)
  async select(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return this.selections.select(p, id);
  }

  /** UC-08: the author cancels, or the selected illustrator steps back (FR-CAND-10). */
  @Delete("candidacies/:id/selection")
  @HttpCode(200)
  async cancel(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return this.selections.cancel(p, id);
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
