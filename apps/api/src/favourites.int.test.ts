import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("favourites: authors save illustrators, illustrators save projects (FR-DISC-06)", () => {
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

  const fav = (cookie: string, method: "GET" | "PUT" | "DELETE", id = "") =>
    app.inject({ method, url: `/api/v1/me/favourites${id ? `/${id}` : ""}`, headers: { origin, cookie } });

  it("saves, lists and removes favourites by role; drafts and unapproved illustrators cannot be saved", async () => {
    const ill = await illustrator();
    const unapproved = await illustrator(false);
    expect((await fav(author.cookie, "PUT", ill.userId)).statusCode).toBe(204);
    expect((await fav(author.cookie, "PUT", ill.userId)).statusCode).toBe(204);
    expect((await fav(author.cookie, "PUT", unapproved.userId)).statusCode).toBe(404);
    const mine = (await fav(author.cookie, "GET")).json().items;
    expect(mine.filter((f: { targetId: string }) => f.targetId === ill.userId)).toEqual([{ targetType: "ILLUSTRATOR", targetId: ill.userId, label: expect.any(String), createdAt: expect.any(String) }]);

    const projectId = await project();
    expect((await fav(ill.cookie, "PUT", projectId)).statusCode).toBe(204);
    expect((await fav(ill.cookie, "GET")).json().items).toMatchObject([{ targetType: "PROJECT", targetId: projectId, label: "The Whispering Library" }]);
    const draft = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie }, payload: {
      title: "Draft", publicSummary: "A draft that nobody should see yet at all.", brief: "x", ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
      budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" }, deadline: inDays(90), visibility: "PUBLIC" } })).json();
    expect((await fav(ill.cookie, "PUT", draft.id)).statusCode).toBe(404);

    expect((await fav(ill.cookie, "DELETE", projectId)).statusCode).toBe(204);
    expect((await fav(ill.cookie, "GET")).json().items).toEqual([]);
  });
});
