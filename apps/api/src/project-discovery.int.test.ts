import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("project discovery (FR-PROJ-04, D-12)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string };

  const body = (over: Record<string, unknown> = {}) => ({
    title: "Moon Garden",
    publicSummary: "A quiet bedtime story set in a garden that only blooms at night.",
    brief: "SECRET BRIEF: thirty-two pages of glowing flowers, moths and a sleepy hedgehog.",
    ageGroupId: ref.ageGroupId,
    genreId: ref.genreId,
    styleIds: [ref.styleId],
    pageCount: 32,
    budgetMin: { amountMinor: 100_000, currency: "GBP" },
    budgetMax: { amountMinor: 200_000, currency: "GBP" },
    deadline: inDays(60),
    visibility: "PUBLIC",
    ...over,
  });

  async function project(over: Record<string, unknown> = {}, publish = true): Promise<string> {
    const p = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie }, payload: body(over) })).json();
    if (publish) {
      const r = await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie: author.cookie } });
      expect(r.statusCode).toBe(200);
    }
    return p.id;
  }

  async function allListedIds(): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const r: Awaited<ReturnType<typeof app.inject>> = await app.inject({ method: "GET", url: `/api/v1/projects?limit=50${cursor ? `&cursor=${cursor}` : ""}` });
      expect(r.statusCode).toBe(200);
      ids.push(...r.json().items.map((i: { id: string }) => i.id));
      cursor = r.json().nextCursor;
    } while (cursor);
    return ids;
  }

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const [style, genre, ageGroup] = await Promise.all([db.style.findFirstOrThrow(), db.genre.findFirstOrThrow(), db.ageGroup.findFirstOrThrow()]);
    ref = { styleId: style.id, genreId: genre.id, ageGroupId: ageGroup.id };
    const a = await signedInUser(app, "AUTHOR");
    await db.user.update({ where: { id: a.userId }, data: { emailVerifiedAt: new Date() } });
    author = a;
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("lists published public projects to anyone as teasers, never drafts or private ones", async () => {
    const open = await project();
    const draft = await project({}, false);
    const hidden = await project({ visibility: "PRIVATE" });

    const first = await app.inject({ method: "GET", url: "/api/v1/projects?limit=1" });
    expect(first.statusCode).toBe(200);
    const page = first.json();
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).not.toHaveProperty("brief");
    expect(page.items[0]).toMatchObject({ access: "teaser", authorName: "Tester" });
    expect(page.nextCursor).toEqual(expect.any(String));
    const second = (await app.inject({ method: "GET", url: `/api/v1/projects?limit=1&cursor=${page.nextCursor}` })).json();
    expect(second.items[0].id).not.toBe(page.items[0].id);

    const ids = await allListedIds();
    expect(ids).toContain(open);
    expect(ids).not.toContain(draft);
    expect(ids).not.toContain(hidden);

    const filtered = (await app.inject({ method: "GET", url: `/api/v1/projects?limit=50&styleId=${ref.styleId}` })).json();
    for (const item of filtered.items) expect(item.styleIds).toContain(ref.styleId);
    expect((await app.inject({ method: "GET", url: "/api/v1/projects?limit=500" })).statusCode).toBe(422);
  });

  it("shows the full brief to the owner and approved illustrators, a teaser to others, and hides drafts", async () => {
    const id = await project();
    const url = `/api/v1/projects/${id}`;

    const anonymous = await app.inject({ method: "GET", url });
    expect(anonymous.json()).toMatchObject({ access: "teaser", title: "Moon Garden" });
    expect(anonymous.json()).not.toHaveProperty("brief");

    const pending = await signedInUser(app, "ILLUSTRATOR");
    expect((await app.inject({ method: "GET", url, headers: { cookie: pending.cookie } })).json().access).toBe("teaser");

    const approved = await signedInUser(app, "ILLUSTRATOR");
    // Stands in for an administrator's approval (the review UI comes later).
    await db.illustratorProfile.upsert({ where: { userId: approved.userId }, create: { userId: approved.userId, reviewStatus: "APPROVED" }, update: { reviewStatus: "APPROVED" } });
    const full = (await app.inject({ method: "GET", url, headers: { cookie: approved.cookie } })).json();
    expect(full).toMatchObject({ access: "full", brief: expect.stringContaining("SECRET BRIEF") });
    expect(full).not.toHaveProperty("version");

    const otherAuthor = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url, headers: { cookie: otherAuthor.cookie } })).json().access).toBe("teaser");

    const owner = await app.inject({ method: "GET", url, headers: { cookie: author.cookie } });
    expect(owner.json()).toMatchObject({ access: "owner", version: 2, brief: expect.stringContaining("SECRET BRIEF") });
    expect(owner.headers.etag).toBe('"2"');

    const draft = await project({}, false);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${draft}`, headers: { cookie: approved.cookie } })).statusCode).toBe(404);
    const priv = await project({ visibility: "PRIVATE" });
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${priv}`, headers: { cookie: approved.cookie } })).statusCode).toBe(404);
  });

  it("drops projects past their deadline from discovery (D-76)", async () => {
    const id = await project();
    await db.project.update({ where: { id }, data: { deadline: new Date(`${inDays(-2)}T00:00:00Z`) } });
    expect(await allListedIds()).not.toContain(id);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${id}`, headers: { cookie: author.cookie } })).json().access).toBe("owner");
  });
});
