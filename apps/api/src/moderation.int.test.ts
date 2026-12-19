import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { systemClock, uuidv7 } from "@ibm/shared";
import { PrismaRestrictedMediaStore, RestrictedMediaHandler } from "@ibm/modules/moderation";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInAdmin, signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("moderation: reports, hide and restore, suspension, audited conversation access (FR-MOD-03 to 05, FR-MSG-08)", () => {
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

  it("a participant reports a message; the admin reads the conversation (audited), hides the project, suspends the sender and resolves", async () => {
    const admin = await signedInAdmin(app, db);
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: author.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    const m = (await app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie, "idempotency-key": randomUUID() }, payload: { body: "rude words" } })).json();

    const report = (cookie: string, payload: object) => app.inject({ method: "POST", url: "/api/v1/reports", headers: { origin, cookie }, payload });
    const stranger = await illustrator();
    expect((await report(stranger.cookie, { targetType: "MESSAGE", targetId: m.id, reason: "harassment" })).statusCode).toBe(404);
    const r = await report(author.cookie, { targetType: "MESSAGE", targetId: m.id, reason: "harassment", details: "Not okay" });
    expect(r.statusCode).toBe(201);
    const reportId = r.json().id;

    expect((await app.inject({ method: "GET", url: "/api/v1/admin/reports", headers: { cookie: author.cookie } })).statusCode).toBe(403);
    const queue = (await app.inject({ method: "GET", url: "/api/v1/admin/reports?status=OPEN", headers: { cookie: admin.cookie } })).json().items;
    expect(queue.find((x: { id: string }) => x.id === reportId)).toMatchObject({ targetType: "MESSAGE", targetLabel: "rude words", reason: "harassment" });

    const convo = (await app.inject({ method: "GET", url: `/api/v1/admin/reports/${reportId}/conversation`, headers: { cookie: admin.cookie } })).json().items;
    expect(convo.map((x: { body: string }) => x.body)).toContain("rude words");
    expect(await db.auditLog.count({ where: { action: "conversation.read", targetId: c.id, actorId: admin.userId } })).toBe(1);

    const hide = (action: string) => app.inject({ method: "POST", url: `/api/v1/admin/projects/${projectId}/moderation`, headers: { origin, cookie: admin.cookie }, payload: { action, reason: "Under review", reportId } });
    expect((await hide("HIDE")).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects?q=Whispering` })).json().items.find((p: { id: string }) => p.id === projectId)).toBeUndefined();
    expect((await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}`, headers: { cookie: ill.cookie } })).json().readOnly).toBe(true);
    expect((await hide("RESTORE")).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}`, headers: { cookie: ill.cookie } })).json().readOnly).toBe(false);

    const suspend = (suspended: boolean) => app.inject({ method: "POST", url: `/api/v1/admin/users/${ill.userId}/suspension`, headers: { origin, cookie: admin.cookie }, payload: { suspended, reason: "Harassment", reportId } });
    expect((await suspend(true)).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie: ill.cookie } })).statusCode).toBe(401);
    expect((await suspend(false)).statusCode).toBe(204);
    expect((await db.user.findUniqueOrThrow({ where: { id: ill.userId } })).status).toBe("ACTIVE");

    const resolve = () => app.inject({ method: "POST", url: `/api/v1/admin/reports/${reportId}/resolution`, headers: { origin, cookie: admin.cookie }, payload: { status: "ACTIONED", outcome: "Sender warned and suspended briefly" } });
    expect((await resolve()).statusCode).toBe(204);
    expect((await resolve()).statusCode).toBe(409);
    expect(await db.moderationAction.count({ where: { reportId } })).toBe(4);
  });

  it("a restricted image suspends its uploader at once with a restricted record (FR-MOD-06, D-38)", async () => {
    const ill = await illustrator();
    const mediaId = uuidv7();
    const handler = new RestrictedMediaHandler(new PrismaRestrictedMediaStore(db), systemClock);
    await handler.handle(ill.userId, mediaId);
    await handler.handle(ill.userId, mediaId);
    expect((await db.user.findUniqueOrThrow({ where: { id: ill.userId } })).status).toBe("SUSPENDED");
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie: ill.cookie } })).statusCode).toBe(401);
    expect(await db.moderationAction.count({ where: { targetId: mediaId, restricted: true } })).toBe(1);
  });
});
