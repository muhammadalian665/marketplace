import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import sharp from "sharp";
import { createPrismaClient } from "@ibm/db";
import { loadConfig, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { systemClock, uuidv7 } from "@ibm/shared";
import { PrismaMediaStore, Uploads } from "@ibm/modules/media";
import { WorkerModule } from "./worker.module.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("upload -> outbox -> process-image -> APPROVED (end to end)", () => {
  const config = loadConfig({
    APP_ENV: "test", PUBLIC_WEB_URL: "http://localhost:3000", API_URL: "http://localhost:4000",
    DATABASE_URL: process.env.DATABASE_URL, SPACES_ENDPOINT: process.env.SPACES_ENDPOINT, SPACES_KEY: "local-access-key",
    SPACES_SECRET: "local-secret-key", SPACES_BUCKET_PREFIX: "ibm-local-", PUBLIC_MEDIA_BASE_URL: "http://localhost:8333/ibm-local-public-media",
    SESSION_SECRET: "x".repeat(32), MODERATION_PROVIDER: "local",
  });
  const db = createPrismaClient(config.DATABASE_URL);
  const storage = new S3ObjectStorage(storageConfigFrom(config));
  let worker: INestApplicationContext;

  beforeAll(async () => {
    await storage.ensureBuckets();
    worker = await NestFactory.createApplicationContext(WorkerModule.register({ config, db }), { logger: false });
    await worker.init();
  });
  afterAll(async () => {
    await worker.close();
    await db.$disconnect();
  });

  it("processes a confirmed upload without any manual step", async () => {
    const uploads = new Uploads(new PrismaMediaStore(db), storage, systemClock);
    const file = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#58a" } }).png().toBuffer();
    const ownerId = uuidv7();
    const intent = await uploads.requestUpload({ userId: ownerId, role: "ILLUSTRATOR" }, "PORTFOLIO", file.length, "image/png");
    await fetch(intent.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/png" } });
    await uploads.confirm(ownerId, intent.mediaId);

    let status = "";
    for (let i = 0; i < 60 && status !== "APPROVED"; i++) {
      await new Promise((r) => setTimeout(r, 500));
      status = (await uploads.status(ownerId, intent.mediaId)).status;
    }
    expect(status).toBe("APPROVED");
    expect(await db.mediaVariant.count({ where: { mediaAssetId: intent.mediaId } })).toBe(2);
  }, 45_000);

  it("adds a name watermark variant only for illustrators who opted in (D-35)", async () => {
    const uploads = new Uploads(new PrismaMediaStore(db), storage, systemClock);
    async function processedFor(optIn: boolean): Promise<string[]> {
      const userId = uuidv7();
      await db.user.create({ data: { id: userId, email: `wm-${userId}@example.com`, passwordHash: "x", displayName: "Maryam Khan", role: "ILLUSTRATOR" } });
      await db.illustratorProfile.create({ data: { userId, watermarkOptIn: optIn } });
      const file = await sharp({ create: { width: 1000, height: 800, channels: 3, background: "#8a5" } }).png().toBuffer();
      const intent = await uploads.requestUpload({ userId, role: "ILLUSTRATOR" }, "PORTFOLIO", file.length, "image/png");
      await fetch(intent.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/png" } });
      await uploads.confirm(userId, intent.mediaId);
      for (let i = 0; i < 60 && (await uploads.status(userId, intent.mediaId)).status !== "APPROVED"; i++) await new Promise((r) => setTimeout(r, 500));
      return (await db.mediaVariant.findMany({ where: { mediaAssetId: intent.mediaId } })).map((v) => v.kind).sort();
    }
    expect(await processedFor(true)).toEqual(["PUBLIC_1600", "THUMB_400", "WATERMARKED_1600"]);
    expect(await processedFor(false)).toEqual(["PUBLIC_1600", "THUMB_400"]);
  }, 60_000);
});
