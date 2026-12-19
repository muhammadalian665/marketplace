import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";
import { uploadApprovedImage } from "./testing-media.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("GET /api/v1/illustrators/{id} (public profile)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let id = "";
  let email = "";

  beforeAll(async () => {
    await new S3ObjectStorage(storageConfigFrom(testConfig)).ensureBuckets();
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const u = await signedInUser(app, "ILLUSTRATOR");
    id = u.userId;
    email = u.email;
    const style = (await app.inject({ method: "GET", url: "/api/v1/reference/styles" })).json().items[0].id;
    await app.inject({
      method: "PUT", url: "/api/v1/me/illustrator-profile", headers: { origin, cookie: u.cookie },
      payload: { bio: "Gentle pencil animals.", country: "GB", styleIds: [style], priceMin32: { amountMinor: 150000, currency: "GBP" }, priceMax32: { amountMinor: 250000, currency: "GBP" } },
    });
    for (let i = 0; i < 6; i++) {
      const m = await uploadApprovedImage(app, u.cookie, `#${(i + 3) * 101}`);
      await app.inject({ method: "POST", url: "/api/v1/me/portfolio-items", headers: { origin, cookie: u.cookie }, payload: { mediaId: m, caption: `Piece ${i + 1}` } });
    }
  }, 90_000);
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  const get = () => app.inject({ method: "GET", url: `/api/v1/illustrators/${id}` });

  it("is not found until the profile is approved", async () => {
    expect((await get()).statusCode).toBe(404);
  });

  it("shows an approved, visible profile with 6 approved images, without the email", async () => {
    await db.illustratorProfile.update({ where: { userId: id }, data: { reviewStatus: "APPROVED" } });
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=60");
    expect(res.json()).toMatchObject({ id, displayName: "Tester", country: "GB", priceMin32: { amountMinor: 150000, currency: "GBP" } });
    expect(res.json().styles[0]).toEqual({ slug: expect.any(String), name: expect.any(String) });
    expect(res.json().portfolio).toHaveLength(6);
    expect(res.json().portfolio[0].caption).toBe("Piece 1");
    expect(res.body).not.toContain(email);
  });

  it("lists the approved profile in GET /illustrators with its work, filtered and paged (FR-DISC-01)", async () => {
    const style = (await app.inject({ method: "GET", url: "/api/v1/reference/styles" })).json().items[0].id;
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const r: Awaited<ReturnType<typeof app.inject>> = await app.inject({ method: "GET", url: `/api/v1/illustrators?limit=50&styleId=${style}${cursor ? `&cursor=${cursor}` : ""}` });
      expect(r.statusCode).toBe(200);
      expect(r.body).not.toContain(email);
      ids.push(...r.json().items.map((i: { id: string }) => i.id));
      cursor = r.json().nextCursor;
    } while (cursor);
    expect(ids).toContain(id);
    const one = await app.inject({ method: "GET", url: "/api/v1/illustrators?limit=1" });
    expect(one.json().items.length).toBeLessThanOrEqual(1);
    expect((await app.inject({ method: "GET", url: "/api/v1/illustrators?limit=500" })).statusCode).toBe(422);
  });

  it("ranks with a stable per-seed order, counts impressions and compares prices through FX (FR-DISC-03 to 05)", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const before = (await db.searchImpressionDaily.findUnique({ where: { day_illustratorId: { day: new Date(`${today}T00:00:00Z`), illustratorId: id } } }))?.impressions ?? 0;
    const list = async (qs: string) => (await app.inject({ method: "GET", url: `/api/v1/illustrators?limit=50&${qs}` })).json();
    const a = (await list("seed=alpha")).items.map((i: { id: string }) => i.id);
    expect((await list("seed=alpha")).items.map((i: { id: string }) => i.id)).toEqual(a);
    const after = (await db.searchImpressionDaily.findUniqueOrThrow({ where: { day_illustratorId: { day: new Date(`${today}T00:00:00Z`), illustratorId: id } } })).impressions;
    expect(after).toBeGreaterThan(before);

    // £1,500 is about $1,875 at 0.8 GBP per USD: inside a $2,000 ceiling, outside $1,800.
    await db.fxRate.deleteMany({ where: { snapshotDate: new Date(`${today}T00:00:00Z`) } });
    await db.fxRate.createMany({ data: [{ snapshotDate: new Date(`${today}T00:00:00Z`), currency: "GBP", unitsPerUsd: 0.8, fetchedAt: new Date() }, { snapshotDate: new Date(`${today}T00:00:00Z`), currency: "USD", unitsPerUsd: 1, fetchedAt: new Date() }] });
    const within = await list("currency=USD&priceUpTo=200000");
    expect(within.items.map((i: { id: string }) => i.id)).toContain(id);
    expect(within.fx).toEqual({ date: today });
    expect((await list("currency=USD&priceUpTo=180000")).items.map((i: { id: string }) => i.id)).not.toContain(id);
    // Stale rates switch conversion off: other currencies no longer match (SDD 11.4).
    await db.fxRate.updateMany({ where: { snapshotDate: new Date(`${today}T00:00:00Z`) }, data: { fetchedAt: new Date(Date.now() - 80 * 3_600_000) } });
    expect((await list("currency=USD&priceUpTo=200000")).items.map((i: { id: string }) => i.id)).not.toContain(id);
    await db.fxRate.deleteMany({ where: { snapshotDate: new Date(`${today}T00:00:00Z`) } });
  });

  it("is not found when hidden or when the account is suspended", async () => {
    await db.illustratorProfile.update({ where: { userId: id }, data: { visibility: "HIDDEN" } });
    expect((await get()).statusCode).toBe(404);
    await db.illustratorProfile.update({ where: { userId: id }, data: { visibility: "VISIBLE" } });
    await db.user.update({ where: { id }, data: { status: "SUSPENDED" } });
    expect((await get()).statusCode).toBe(404);
    await db.user.update({ where: { id }, data: { status: "ACTIVE" } });
    expect((await get()).statusCode).toBe(200);
  });
});
