import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("candidacy: apply, list, decline, withdraw (FR-CAND-01, 08, 09, 11)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string };

  const body = (over: Record<string, unknown> = {}) => ({
    title: "The Kite Thief",
    publicSummary: "A mischievous crow steals every kite in town, until one girl asks why.",
    brief: "A 32-page picture book about wind, kites and making friends with a crow.",
    ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
    budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" },
    deadline: inDays(90), visibility: "PUBLIC", ...over,
  });

  async function project(over: Record<string, unknown> = {}, publish = true): Promise<string> {
    const p = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie }, payload: body(over) })).json();
    if (publish) expect((await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie: author.cookie } })).statusCode).toBe(200);
    return p.id;
  }

  /** An illustrator with a verified email and, unless told otherwise, an approved profile. */
  async function illustrator(approved = true, verified = true) {
    const u = await signedInUser(app, "ILLUSTRATOR");
    if (verified) await db.user.update({ where: { id: u.userId }, data: { emailVerifiedAt: new Date() } });
    if (approved)
      await db.illustratorProfile.upsert({ where: { userId: u.userId }, create: { userId: u.userId, reviewStatus: "APPROVED" }, update: { reviewStatus: "APPROVED" } });
    return u;
  }

  const apply = (cookie: string, projectId: string, message?: string) =>
    app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie }, payload: message === undefined ? {} : { message } });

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

  it("an approved illustrator applies once; both sides see the candidacy, with history and an event", async () => {
    const projectId = await project();
    const ill = await illustrator();

    const res = await apply(ill.cookie, projectId, "  I love drawing crows in ink.  ");
    expect(res.statusCode).toBe(201);
    const c = res.json();
    expect(c).toMatchObject({ status: "CONSIDERING", source: "APPLICATION", projectId, projectTitle: "The Kite Thief", message: "I love drawing crows in ink." });

    expect((await apply(ill.cookie, projectId)).statusCode).toBe(409);

    const forAuthor = (await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}/candidacies`, headers: { cookie: author.cookie } })).json();
    expect(forAuthor.items).toHaveLength(1);
    expect(forAuthor.items[0]).toMatchObject({ id: c.id, illustratorId: ill.userId, illustratorName: "Tester", status: "CONSIDERING", message: "I love drawing crows in ink." });

    const mine = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies", headers: { cookie: ill.cookie } })).json();
    expect(mine.items.map((i: { id: string }) => i.id)).toEqual([c.id]);

    const transitions = await db.candidacyTransition.findMany({ where: { candidacyId: c.id } });
    expect(transitions).toEqual([expect.objectContaining({ fromStatus: null, toStatus: "CONSIDERING", event: "APPLICATION_SUBMITTED", actor: "ILLUSTRATOR", actorUserId: ill.userId })]);
    expect(await db.outboxEvent.findFirst({ where: { aggregateId: c.id, type: "ApplicationSubmitted" } })).not.toBeNull();
  });

  it("refuses unverified, unapproved and non-illustrators, and projects that are not open to applications", async () => {
    const projectId = await project();
    expect((await apply((await illustrator(true, false)).cookie, projectId)).statusCode).toBe(403);
    expect((await apply((await illustrator(false)).cookie, projectId)).statusCode).toBe(403);
    expect((await apply(author.cookie, projectId)).statusCode).toBe(403);

    const ill = await illustrator();
    expect((await apply(ill.cookie, await project({}, false))).statusCode).toBe(404);
    expect((await apply(ill.cookie, await project({ visibility: "PRIVATE" }))).statusCode).toBe(404);
    const late = await project();
    await db.project.update({ where: { id: late }, data: { deadline: new Date(`${inDays(-1)}T00:00:00Z`) } });
    expect((await apply(ill.cookie, late)).statusCode).toBe(409);

    // Only the project's author sees its candidates.
    const other = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${projectId}/candidacies`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
  });

  it("only the author declines, only the illustrator withdraws, and both are final (D-30)", async () => {
    const projectId = await project();
    const a = await illustrator();
    const b = await illustrator();
    const ca = (await apply(a.cookie, projectId)).json().id;
    const cb = (await apply(b.cookie, projectId)).json().id;
    const post = (cookie: string, path: string) => app.inject({ method: "POST", url: `/api/v1/candidacies/${path}`, headers: { origin, cookie } });

    expect((await post(a.cookie, `${ca}/rejection`)).statusCode).toBe(404);
    const other = await signedInUser(app, "AUTHOR");
    expect((await post(other.cookie, `${ca}/rejection`)).statusCode).toBe(404);

    const rejected = await post(author.cookie, `${ca}/rejection`);
    expect(rejected.json()).toEqual({ id: ca, status: "REJECTED_BY_AUTHOR" });
    expect((await post(author.cookie, `${ca}/rejection`)).statusCode).toBe(409);
    expect((await post(a.cookie, `${ca}/withdrawal`)).statusCode).toBe(409);

    expect((await post(a.cookie, `${cb}/withdrawal`)).statusCode).toBe(404);
    expect((await post(b.cookie, `${cb}/withdrawal`)).json()).toEqual({ id: cb, status: "WITHDRAWN_BY_ILLUSTRATOR" });

    const considering = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies?status=CONSIDERING", headers: { cookie: b.cookie } })).json();
    expect(considering.items).toHaveLength(0);
    const withdrawn = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies?status=WITHDRAWN_BY_ILLUSTRATOR", headers: { cookie: b.cookie } })).json();
    expect(withdrawn.items.map((i: { id: string }) => i.id)).toEqual([cb]);
  });
});
