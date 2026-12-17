import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { systemClock } from "@ibm/shared";
import { ExpireInvitations, PrismaCandidacyStore } from "@ibm/modules/candidacy";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("invitations: invite, accept, decline, revoke, re-invite (FR-CAND-02 to 06)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string };

  async function project(visibility: "PUBLIC" | "PRIVATE" = "PUBLIC"): Promise<string> {
    const p = (
      await app.inject({
        method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie },
        payload: {
          title: "The Whispering Library", publicSummary: "Books that whisper their stories to anyone who listens.", brief: "SECRET: a library at night, books fluttering like birds.",
          ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
          budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" }, deadline: inDays(90), visibility,
        },
      })
    ).json();
    await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie: author.cookie } });
    return p.id;
  }

  async function illustrator(approved = true) {
    const u = await signedInUser(app, "ILLUSTRATOR");
    await db.user.update({ where: { id: u.userId }, data: { emailVerifiedAt: new Date() } });
    if (approved)
      await db.illustratorProfile.upsert({ where: { userId: u.userId }, create: { userId: u.userId, reviewStatus: "APPROVED" }, update: { reviewStatus: "APPROVED" } });
    return u;
  }

  const invite = (cookie: string, projectId: string, illustratorId: string) =>
    app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/invitations`, headers: { origin, cookie }, payload: { illustratorId } });
  const answer = (cookie: string, invitationId: string, verb: "acceptance" | "decline") =>
    app.inject({ method: "POST", url: `/api/v1/invitations/${invitationId}/${verb}`, headers: { origin, cookie } });
  const revoke = (cookie: string, invitationId: string) => app.inject({ method: "DELETE", url: `/api/v1/invitations/${invitationId}`, headers: { origin, cookie } });

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const [style, genre, ageGroup] = await Promise.all([db.style.findFirstOrThrow(), db.genre.findFirstOrThrow(), db.ageGroup.findFirstOrThrow()]);
    ref = { styleId: style.id, genreId: genre.id, ageGroupId: ageGroup.id };
    author = await signedInUser(app, "AUTHOR");
    await db.user.update({ where: { id: author.userId }, data: { emailVerifiedAt: new Date() } });
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("invites an approved illustrator once; the invitee sees it and the private brief, others do not", async () => {
    const projectId = await project("PRIVATE");
    const ill = await illustrator();

    const res = await invite(author.cookie, projectId, ill.userId);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: "AWAITING_RESPONSE", source: "INVITATION", illustratorId: ill.userId, pendingInvitation: { id: expect.any(String), expiresAt: expect.any(String) } });
    expect((await invite(author.cookie, projectId, ill.userId)).statusCode).toBe(409);

    expect((await invite(author.cookie, projectId, (await illustrator(false)).userId)).statusCode).toBe(422);
    expect((await invite((await signedInUser(app, "AUTHOR")).cookie, projectId, ill.userId)).statusCode).toBe(404);

    const mine = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies", headers: { cookie: ill.cookie } })).json().items;
    expect(mine[0]).toMatchObject({ projectId, status: "AWAITING_RESPONSE", pendingInvitation: { id: res.json().pendingInvitation.id } });

    const brief = await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}`, headers: { cookie: ill.cookie } });
    expect(brief.json()).toMatchObject({ access: "full", brief: expect.stringContaining("SECRET") });
    const stranger = await illustrator();
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}`, headers: { cookie: stranger.cookie } })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: stranger.cookie }, payload: {} })).statusCode).toBe(404);
  });

  it("the invitee accepts or declines; the author revokes; only the right people can", async () => {
    const projectId = await project();
    const a = await illustrator();
    const b = await illustrator();
    const c = await illustrator();
    const ia = (await invite(author.cookie, projectId, a.userId)).json().pendingInvitation.id;
    const ib = (await invite(author.cookie, projectId, b.userId)).json().pendingInvitation.id;
    const ic = (await invite(author.cookie, projectId, c.userId)).json().pendingInvitation.id;

    expect((await answer(b.cookie, ia, "acceptance")).statusCode).toBe(404);
    expect((await answer(a.cookie, ia, "acceptance")).json()).toEqual({ id: ia, status: "CONSIDERING" });
    expect((await answer(a.cookie, ia, "decline")).statusCode).toBe(409);

    expect((await answer(b.cookie, ib, "decline")).json()).toEqual({ id: ib, status: "DECLINED_BY_ILLUSTRATOR" });

    expect((await revoke(c.cookie, ic)).statusCode).toBe(404);
    expect((await revoke(author.cookie, ic)).json()).toEqual({ id: ic, status: "CLOSED_WITHOUT_RESPONSE" });
    expect((await answer(c.cookie, ic, "acceptance")).statusCode).toBe(409);
    // D-60: a revoked invitation cannot be followed by another; only an expired one can.
    expect((await invite(author.cookie, projectId, c.userId)).statusCode).toBe(409);
  });

  it("the expiry job closes due invitations; re-invites only after expiry; answers after expiry are refused (D-16, D-60, UC-15)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const first = (await invite(author.cookie, projectId, ill.userId)).json();

    await db.invitation.update({ where: { id: first.pendingInvitation.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    expect((await answer(ill.cookie, first.pendingInvitation.id, "acceptance")).statusCode).toBe(409);

    // The expiry job (UC-15, FR-CAND-05) closes it; running it again changes nothing.
    const job = new ExpireInvitations(new PrismaCandidacyStore(db), systemClock);
    expect(await job.run()).toBeGreaterThanOrEqual(1);
    expect(await db.invitation.findUniqueOrThrow({ where: { id: first.pendingInvitation.id } })).toMatchObject({ status: "EXPIRED_BY_SYSTEM" });
    expect(await db.candidacy.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: "CLOSED_WITHOUT_RESPONSE" });
    expect(await db.candidacyTransition.findFirst({ where: { candidacyId: first.id, event: "INVITATION_EXPIRED" } })).toMatchObject({ actor: "SYSTEM", actorUserId: null });
    expect(await db.outboxEvent.count({ where: { aggregateId: first.id, type: "InvitationExpired" } })).toBe(1);
    const version = (await db.candidacy.findUniqueOrThrow({ where: { id: first.id } })).version;
    await job.run();
    expect((await db.candidacy.findUniqueOrThrow({ where: { id: first.id } })).version).toBe(version);

    const again = await invite(author.cookie, projectId, ill.userId);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toMatchObject({ id: first.id, status: "AWAITING_RESPONSE" });
    expect(again.json().pendingInvitation.id).not.toBe(first.pendingInvitation.id);
    expect(await db.invitation.count({ where: { candidacyId: first.id } })).toBe(2);
  });

  it("applying while invited counts as accepting, even on a private project (D-59)", async () => {
    const projectId = await project("PRIVATE");
    const ill = await illustrator();
    const inv = (await invite(author.cookie, projectId, ill.userId)).json();
    const res = await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: { message: "Yes please!" } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ id: inv.id, status: "CONSIDERING", pendingInvitation: null });
    expect((await db.invitation.findUniqueOrThrow({ where: { id: inv.pendingInvitation.id } })).status).toBe("ACCEPTED");
  });
});
