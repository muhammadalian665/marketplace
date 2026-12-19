import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import sharp from "sharp";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { uuidv7 } from "@ibm/shared";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInAdmin, signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("admin decision on images that need review (FR-MOD-02, D-36)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const storage = new S3ObjectStorage(storageConfigFrom(testConfig));

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  async function uncertain(ownerId: string): Promise<string> {
    const id = uuidv7();
    const key = `test/${id}`;
    const file = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#6a9" } }).png().toBuffer();
    await storage.put("quarantine", key, file, "image/png");
    await db.mediaAsset.create({ data: { id, ownerId, purpose: "PORTFOLIO", status: "NEEDS_REVIEW", quarantineKey: key, declaredBytes: file.length, contentType: "image/png", width: 800, height: 600 } });
    return id;
  }

  it("lists uncertain images with a preview; approval publishes variants, rejection removes the file; both audited", async () => {
    const admin = await signedInAdmin(app, db);
    const owner = await signedInUser(app, "ILLUSTRATOR");
    const a = await uncertain(owner.userId);
    const b = await uncertain(owner.userId);

    expect((await app.inject({ method: "GET", url: "/api/v1/admin/media", headers: { cookie: owner.cookie } })).statusCode).toBe(403);
    const list = (await app.inject({ method: "GET", url: "/api/v1/admin/media", headers: { cookie: admin.cookie } })).json().items;
    expect(list.find((i: { id: string }) => i.id === a)).toMatchObject({ purpose: "PORTFOLIO", previewUrl: expect.stringContaining("http") });

    const decide = (id: string, decision: string) => app.inject({ method: "POST", url: `/api/v1/admin/media/${id}/decision`, headers: { origin, cookie: admin.cookie }, payload: { decision } });
    expect((await decide(a, "APPROVE")).json()).toEqual({ id: a, status: "APPROVED" });
    expect(await db.mediaVariant.count({ where: { mediaAssetId: a } })).toBeGreaterThan(0);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: a } })).originalKey).not.toBeNull();
    expect((await decide(a, "APPROVE")).statusCode).toBe(409);

    expect((await decide(b, "REJECT")).json()).toEqual({ id: b, status: "REJECTED" });
    expect(await storage.size("quarantine", `test/${b}`)).toBeNull();
    expect(await db.auditLog.count({ where: { targetId: { in: [a, b] }, actorId: admin.userId } })).toBe(2);
  });
});
