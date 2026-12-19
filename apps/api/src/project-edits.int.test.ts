import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { DeliverEmail, LocalEmailSender, MessageEmailRule, NotifyOnEvent, PrismaMessageEmailStore, PrismaNotificationStore } from "@ibm/modules/notifications";
import { systemClock } from "@ibm/shared";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("published project edits: versioned, material edits notified, locked once matched (FR-PROJ-03, D-61)", () => {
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

  const store = () => new PrismaNotificationStore(db);
  const edit = async (projectId: string, body: object) => {
    const etag = (await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}`, headers: { cookie: author.cookie } })).headers.etag as string;
    return app.inject({ method: "PATCH", url: `/api/v1/projects/${projectId}`, headers: { origin, cookie: author.cookie, "if-match": etag }, payload: body });
  };

  it("versions every edit; material edits notify each active candidate; descriptions do not", async () => {
    const projectId = await project();
    const a = await illustrator();
    const b = await illustrator();
    for (const u of [a, b]) await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: u.cookie }, payload: {} });

    expect((await edit(projectId, { title: "The Whispering Library, Revised" })).statusCode).toBe(200);
    expect((await edit(projectId, { pageCount: 40 })).statusCode).toBe(200);
    expect((await edit(projectId, { deadline: "2020-01-01" })).statusCode).toBe(422);

    const versions = (await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}/versions`, headers: { cookie: author.cookie } })).json().items;
    expect(versions.map((v: { changedFields: string[]; isMaterial: boolean }) => [v.changedFields, v.isMaterial])).toEqual([[["pageCount"], true], [["title"], false]]);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}/versions`, headers: { cookie: a.cookie } })).statusCode).toBe(404);

    const events = await db.outboxEvent.findMany({ where: { aggregateId: projectId, type: "ProjectMaterialEdited" } });
    expect(events).toHaveLength(1);
    const jobs = await new NotifyOnEvent(store(), "http://web.test").handle({ id: events[0]!.id, type: events[0]!.type, payload: events[0]!.payload as Record<string, unknown> });
    expect(jobs.map((j) => j.userId).sort()).toEqual([a.userId, b.userId].sort());
  });

  it("locks material fields once an illustrator is selected; descriptions stay editable", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const c = (await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} })).json();
    await app.inject({ method: "POST", url: `/api/v1/candidacies/${c.id}/selection`, headers: { origin, cookie: author.cookie } });
    expect((await edit(projectId, { pageCount: 48 })).statusCode).toBe(409);
    expect((await edit(projectId, { publicSummary: "Books that whisper their stories, now with more owls." })).statusCode).toBe(200);
  });
});
