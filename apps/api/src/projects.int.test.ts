import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("/api/v1/projects (FR-PROJ-01, FR-PROJ-02)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };

  const draft = () => ({
    title: "The Lighthouse Cat",
    publicSummary: "A picture book about a cat who keeps a lighthouse.",
    brief: "Thirty-two pages of night seas, warm lamplight and one very brave cat. Soft watercolour wanted.",
    ageGroupId: ref.ageGroupId,
    genreId: ref.genreId,
    styleIds: [ref.styleId],
    pageCount: 32,
    budgetMin: { amountMinor: 200_000, currency: "GBP" },
    budgetMax: { amountMinor: 400_000, currency: "GBP" },
    deadline: inDays(90),
    visibility: "PUBLIC",
  });

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const [style, genre, ageGroup] = await Promise.all([db.style.findFirstOrThrow(), db.genre.findFirstOrThrow(), db.ageGroup.findFirstOrThrow()]);
    ref = { styleId: style.id, genreId: genre.id, ageGroupId: ageGroup.id };
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("creates a draft, edits it with If-Match, and lists it as the author's own", async () => {
    const { cookie } = await signedInUser(app, "AUTHOR");
    const created = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: draft() });
    expect(created.statusCode).toBe(201);
    const p = created.json();
    expect(p).toMatchObject({ status: "DRAFT", visibility: "PUBLIC", pageCount: 32, version: 1, budgetMin: { amountMinor: 200_000, currency: "GBP" } });
    expect(created.headers.etag).toBe('"1"');

    const edited = await app.inject({ method: "PATCH", url: `/api/v1/projects/${p.id}`, headers: { origin, cookie, "if-match": '"1"' }, payload: { title: "The Lighthouse Cat Returns", pageCount: 40 } });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ title: "The Lighthouse Cat Returns", pageCount: 40, version: 2 });

    const stale = await app.inject({ method: "PATCH", url: `/api/v1/projects/${p.id}`, headers: { origin, cookie, "if-match": '"1"' }, payload: { title: "Too late" } });
    expect(stale.statusCode).toBe(412);

    const mine = await app.inject({ method: "GET", url: "/api/v1/me/projects", headers: { cookie } });
    expect(mine.json().items.map((x: { id: string }) => x.id)).toContain(p.id);
  });

  it("refuses bad ranges, unknown taxonomy and illustrators", async () => {
    const { cookie } = await signedInUser(app, "AUTHOR");
    const backwards = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), budgetMin: { amountMinor: 500_000, currency: "GBP" } } });
    expect(backwards.statusCode).toBe(422);
    expect(backwards.json().errors[0].field).toBe("budgetMax");
    const mixed = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), budgetMax: { amountMinor: 400_000, currency: "USD" } } });
    expect(mixed.statusCode).toBe(422);
    const pages = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), pageCount: 4 } });
    expect(pages.json().errors[0].field).toBe("pageCount");
    const unknown = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), styleIds: ["00000000-0000-7000-8000-000000000000"] } });
    expect(unknown.statusCode).toBe(422);
    const none = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), styleIds: [] } });
    expect(none.json().errors[0].field).toBe("styleIds");

    const illustrator = await signedInUser(app, "ILLUSTRATOR");
    const refused = await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: illustrator.cookie }, payload: draft() });
    expect(refused.statusCode).toBe(404);
  });

  it("publishes only with a verified email and a future deadline, then stops draft edits", async () => {
    const { cookie, userId } = await signedInUser(app, "AUTHOR");
    const p = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: draft() })).json();

    const unverified = await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie } });
    expect(unverified.statusCode).toBe(403);

    await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    const past = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie }, payload: { ...draft(), deadline: inDays(-1) } })).json();
    const late = await app.inject({ method: "POST", url: `/api/v1/projects/${past.id}/publication`, headers: { origin, cookie } });
    expect(late.statusCode).toBe(422);
    expect(late.json().errors[0].field).toBe("deadline");

    const published = await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie } });
    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({ status: "OPEN", version: 2 });
    expect(published.json().publishedAt).not.toBeNull();

    const event = await db.outboxEvent.findFirst({ where: { aggregateId: p.id, type: "ProjectPublished" } });
    expect(event).not.toBeNull();

    const again = await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie } });
    expect(again.statusCode).toBe(409);
    // FR-PROJ-03: a published project is edited with version history.
    const edit = await app.inject({ method: "PATCH", url: `/api/v1/projects/${p.id}`, headers: { origin, cookie }, payload: { title: "Changed" } });
    expect(edit.statusCode).toBe(200);
    expect(await db.projectVersion.count({ where: { projectId: p.id } })).toBe(1);
  });

  it("hides other authors' projects as not found", async () => {
    const owner = await signedInUser(app, "AUTHOR");
    const p = (await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: owner.cookie }, payload: draft() })).json();
    const other = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${p.id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await app.inject({ method: "PATCH", url: `/api/v1/projects/${p.id}`, headers: { origin, cookie: other.cookie }, payload: { title: "Mine now" } })).statusCode).toBe(404);
    // Anonymous callers may look up projects now (FR-PROJ-04), but a draft is still not found.
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${p.id}` })).statusCode).toBe(404);
  });
});
