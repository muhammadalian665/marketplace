import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import sharp from "sharp";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { NoWatermarks, PrismaMediaStore, ProcessImage, SharpImageProcessor } from "@ibm/modules/media";
import { systemClock } from "@ibm/shared";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("author photo (FR-PROF-01)", () => {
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

  async function avatar(cookie: string, purpose = "AVATAR"): Promise<string> {
    const file = await sharp({ create: { width: 500, height: 500, channels: 3, background: "#c96" } }).png().toBuffer();
    const i = (await app.inject({ method: "POST", url: "/api/v1/media/upload-intents", headers: { origin, cookie }, payload: { purpose, sizeBytes: file.length, contentType: "image/png" } })).json();
    await fetch(i.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/png" } });
    await app.inject({ method: "POST", url: `/api/v1/media/${i.mediaId}/confirm`, headers: { origin, cookie } });
    await new ProcessImage(new PrismaMediaStore(db), new S3ObjectStorage(storageConfigFrom(testConfig)), new SharpImageProcessor(),
      { screen: async () => ({ verdict: "SAFE", labels: [] }) }, new NoWatermarks(), systemClock).execute(i.mediaId);
    return i.mediaId;
  }

  it("sets an approved photo, replaces it (deleting the old one) and refuses other people's media", async () => {
    const { cookie } = await signedInUser(app, "AUTHOR");
    const put = (photoMediaId: string | null) =>
      app.inject({ method: "PUT", url: "/api/v1/me/author-profile", headers: { origin, cookie }, payload: { bio: null, country: "GB", photoMediaId } });
    const first = await avatar(cookie);
    const r1 = await put(first);
    expect(r1.json()).toMatchObject({ photoMediaId: first, photoStatus: "APPROVED" });
    expect((await fetch(r1.json().photoUrl)).status).toBe(200);

    const second = await avatar(cookie);
    expect((await put(second)).json().photoMediaId).toBe(second);
    expect((await fetch(r1.json().photoUrl)).status).toBeGreaterThanOrEqual(400);

    const stranger = await signedInUser(app, "AUTHOR");
    const theirs = await avatar(stranger.cookie);
    expect((await put(theirs)).statusCode).toBe(404);
    expect((await put(null)).json()).toMatchObject({ photoMediaId: null, photoUrl: null });
  });
});
