import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { PrismaProfilesStore } from "@ibm/modules/profiles";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("search: keywords, availability and price filters (FR-DISC-01, 02)", () => {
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

  it("finds projects by keyword and budget, illustrators by keyword, availability and price", async () => {
    const word = `zebrafinch${Date.now()}`;
    const projectId = await project();
    await db.project.update({ where: { id: projectId }, data: { title: `The ${word} Parade` } });
    const projects = async (qs: string) => (await app.inject({ method: "GET", url: `/api/v1/projects?${qs}` })).json().items.map((p: { id: string }) => p.id);
    expect(await projects(`q=${word}`)).toEqual([projectId]);
    expect(await projects(`q=${word}&budgetUpTo=100000&currency=GBP`)).toEqual([]);
    expect(await projects(`q=${word}&budgetUpTo=250000&currency=GBP`)).toEqual([projectId]);
    expect(await projects(`q=${word}&currency=USD`)).toEqual([]);
    // With a fresh snapshot (0.8 GBP per USD) the £2,000 minimum is about $2,500 (SDD 11.4).
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    await db.fxRate.deleteMany({ where: { snapshotDate: today } });
    await db.fxRate.createMany({ data: [{ snapshotDate: today, currency: "GBP", unitsPerUsd: 0.8, fetchedAt: new Date() }, { snapshotDate: today, currency: "USD", unitsPerUsd: 1, fetchedAt: new Date() }] });
    expect(await projects(`q=${word}&currency=USD&budgetUpTo=260000`)).toEqual([projectId]);
    expect(await projects(`q=${word}&currency=USD&budgetUpTo=240000`)).toEqual([]);
    await db.fxRate.deleteMany({ where: { snapshotDate: today } });

    const ill = await illustrator();
    await db.illustratorProfile.update({ where: { userId: ill.userId }, data: { bio: `I paint ${word} birds`, availability: "LIMITED", priceMin32Minor: 150_000n, priceMax32Minor: 300_000n, priceCurrency: "GBP" } });
    // Listing also needs a complete profile and approved portfolio; the filters live in the store query.
    const store = new PrismaProfilesStore(db);
    const ids = async (f: Parameters<PrismaProfilesStore["listListableCandidates"]>[0]) => (await store.listListableCandidates(f)).map((r) => r.userId);
    expect(await ids({ q: word, limit: 10 })).toEqual([ill.userId]);
    expect(await ids({ q: word, availability: "AVAILABLE", limit: 10 })).toEqual([]);
    expect(await ids({ q: word, availability: "LIMITED", priceUpTo: 200_000, currency: "GBP", limit: 10 })).toEqual([ill.userId]);
    expect(await ids({ q: word, priceUpTo: 100_000, currency: "GBP", limit: 10 })).toEqual([]);
    expect((await app.inject({ method: "GET", url: `/api/v1/illustrators?q=${word}&availability=LIMITED&priceUpTo=200000&currency=GBP` })).statusCode).toBe(200);
  });
});
