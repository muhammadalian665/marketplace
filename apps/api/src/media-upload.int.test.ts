import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("signed uploads (SAD 16 stages 1-3)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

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

  const intent = (cookie: string, payload: object) => app.inject({ method: "POST", url: "/api/v1/media/upload-intents", headers: { origin, cookie }, payload });

  it("uploads directly to quarantine, confirms, and queues processing through the outbox", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    const res = await intent(cookie, { purpose: "PORTFOLIO", sizeBytes: png.length, contentType: "image/png" });
    expect(res.statusCode).toBe(201);
    const { mediaId, uploadUrl } = res.json();
    expect(uploadUrl).toContain("ibm-local-quarantine");

    const early = await app.inject({ method: "POST", url: `/api/v1/media/${mediaId}/confirm`, headers: { origin, cookie } });
    expect(early.statusCode).toBe(409);

    expect((await fetch(uploadUrl, { method: "PUT", body: png, headers: { "content-type": "image/png" } })).status).toBe(200);
    const confirmed = await app.inject({ method: "POST", url: `/api/v1/media/${mediaId}/confirm`, headers: { origin, cookie } });
    expect(confirmed.statusCode).toBe(202);
    expect(confirmed.json()).toEqual({ status: "PENDING_SCAN" });
    expect((await app.inject({ method: "GET", url: `/api/v1/media/${mediaId}`, headers: { cookie } })).json().status).toBe("PENDING_SCAN");
    expect(await db.outboxEvent.count({ where: { aggregateId: mediaId, type: "media.upload-confirmed" } })).toBe(1);

    const stranger = await signedInUser(app, "ILLUSTRATOR");
    expect((await app.inject({ method: "GET", url: `/api/v1/media/${mediaId}`, headers: { cookie: stranger.cookie } })).statusCode).toBe(404);
  });

  it("refuses SVG, oversize files, and portfolio uploads by authors", async () => {
    const ill = await signedInUser(app, "ILLUSTRATOR");
    expect((await intent(ill.cookie, { purpose: "PORTFOLIO", sizeBytes: 100, contentType: "image/svg+xml" })).statusCode).toBe(409);
    expect((await intent(ill.cookie, { purpose: "ATTACHMENT", sizeBytes: 6 * 1024 * 1024, contentType: "image/jpeg" })).statusCode).toBe(409);
    const author = await signedInUser(app, "AUTHOR");
    expect((await intent(author.cookie, { purpose: "PORTFOLIO", sizeBytes: 100, contentType: "image/png" })).statusCode).toBe(409);
    expect((await intent(author.cookie, { purpose: "AVATAR", sizeBytes: 100, contentType: "image/png" })).statusCode).toBe(201);
  });

  it("stops at 20 live portfolio images (D-34)", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    for (let i = 0; i < 20; i++) expect((await intent(cookie, { purpose: "PORTFOLIO", sizeBytes: 100, contentType: "image/png" })).statusCode).toBe(201);
    const over = await intent(cookie, { purpose: "PORTFOLIO", sizeBytes: 100, contentType: "image/png" });
    expect(over.statusCode).toBe(409);
    expect(over.json().detail).toContain("20");
  });
});
