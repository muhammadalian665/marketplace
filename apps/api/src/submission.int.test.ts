import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";
import { uploadApprovedImage } from "./testing-media.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("POST /api/v1/me/illustrator-profile/submission (FR-PROF-04, BRULE-01)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  beforeAll(async () => {
    await new S3ObjectStorage(storageConfigFrom(testConfig)).ensureBuckets();
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("lists what is missing, refuses with 5 images and accepts with 6 approved", async () => {
    const { cookie, userId } = await signedInUser(app, "ILLUSTRATOR");
    const first = async (k: string) => (await app.inject({ method: "GET", url: `/api/v1/reference/${k}` })).json().items[0].id as string;
    await app.inject({
      method: "PUT", url: "/api/v1/me/illustrator-profile", headers: { origin, cookie },
      payload: { bio: "Ink and watercolour.", country: "GB", styleIds: [await first("styles")], genreIds: [await first("genres")], ageGroupIds: [await first("age-groups")],
        priceMin32: { amountMinor: 200000, currency: "GBP" }, priceMax32: { amountMinor: 300000, currency: "GBP" } },
    });
    expect((await app.inject({ method: "GET", url: "/api/v1/me/illustrator-profile", headers: { cookie } })).json().missingForSubmission).toEqual(["portfolio"]);

    for (let i = 0; i < 5; i++) {
      const media = await uploadApprovedImage(app, cookie, `#${(i + 2) * 111}`);
      await app.inject({ method: "POST", url: "/api/v1/me/portfolio-items", headers: { origin, cookie }, payload: { mediaId: media } });
    }
    const submit = () => app.inject({ method: "POST", url: "/api/v1/me/illustrator-profile/submission", headers: { origin, cookie } });
    const refused = await submit();
    expect(refused.statusCode).toBe(409);
    expect(refused.json().detail).toContain("portfolio");

    const sixth = await uploadApprovedImage(app, cookie, "#246");
    await app.inject({ method: "POST", url: "/api/v1/me/portfolio-items", headers: { origin, cookie }, payload: { mediaId: sixth } });
    const ok = await submit();
    expect(ok.statusCode).toBe(200);
    expect(ok.json().reviewStatus).toBe("PENDING_REVIEW");
    expect(await db.outboxEvent.count({ where: { aggregateId: userId, type: "profiles.submitted-for-review" } })).toBe(1);
    expect((await submit()).statusCode).toBe(409);
  }, 60_000);
});
