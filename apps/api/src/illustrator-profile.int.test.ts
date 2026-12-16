import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("/api/v1/me/illustrator-profile", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { style: string; genre: string; age: string };
  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const first = async (k: string) => (await app.inject({ method: "GET", url: `/api/v1/reference/${k}` })).json().items[0].id as string;
    ref = { style: await first("styles"), genre: await first("genres"), age: await first("age-groups") };
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("starts as a DRAFT default, then saves the full profile with an ETag", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    const initial = await app.inject({ method: "GET", url: "/api/v1/me/illustrator-profile", headers: { cookie } });
    expect(initial.json()).toMatchObject({ reviewStatus: "DRAFT", visibility: "VISIBLE", availability: "AVAILABLE" });

    const put = await app.inject({
      method: "PUT", url: "/api/v1/me/illustrator-profile", headers: { origin, cookie },
      payload: {
        bio: "Soft watercolour animals.", country: "pk", styleIds: [ref.style, ref.style], genreIds: [ref.genre], ageGroupIds: [ref.age],
        priceMin32: { amountMinor: 250000, currency: "GBP" }, priceMax32: { amountMinor: 450000, currency: "GBP" },
        perSpreadRate: { amountMinor: 15000, currency: "GBP" }, availability: "LIMITED", availableFrom: "2027-02-01", booksIllustrated: 4,
      },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ country: "PK", styleIds: [ref.style], priceMin32: { amountMinor: 250000, currency: "GBP" }, availability: "LIMITED" });
    expect(put.headers.etag).toBe(`"${put.json().version}"`);
  });

  it("refuses unknown taxonomy IDs, mixed currencies and a stale If-Match (412)", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    const put = (payload: object, headers: Record<string, string> = {}) =>
      app.inject({ method: "PUT", url: "/api/v1/me/illustrator-profile", headers: { origin, cookie, ...headers }, payload });
    const unknown = await put({ styleIds: ["00000000-0000-7000-8000-000000000000"] });
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json().errors[0].field).toBe("styleIds");
    expect((await put({ priceMin32: { amountMinor: 1, currency: "GBP" }, priceMax32: { amountMinor: 2, currency: "USD" } })).statusCode).toBe(409);

    const v1 = await put({ bio: "first" });
    const etag = String(v1.headers.etag);
    expect((await put({ bio: "second" }, { "if-match": etag })).statusCode).toBe(200);
    expect((await put({ bio: "third" }, { "if-match": etag })).statusCode).toBe(412);
  });

  it("hiding the profile keeps review status (D-07); authors get 404", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    const hidden = await app.inject({ method: "PUT", url: "/api/v1/me/illustrator-profile", headers: { origin, cookie }, payload: { visibility: "HIDDEN" } });
    expect(hidden.json()).toMatchObject({ visibility: "HIDDEN", reviewStatus: "DRAFT" });
    const author = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: "/api/v1/me/illustrator-profile", headers: { cookie: author.cookie } })).statusCode).toBe(404);
  });
});
