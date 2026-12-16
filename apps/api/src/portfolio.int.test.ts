import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";
import { uploadApprovedImage } from "./testing-media.js";

const run = process.env.DATABASE_URL && process.env.SPACES_ENDPOINT ? describe : describe.skip;

run("/api/v1/me/portfolio-items (FR-PROF-03)", () => {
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

  it("adds approved images, captions and reorders them, and deletes one from public delivery", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    const call = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
      app.inject({ method, url: `/api/v1/me/portfolio-items${url}`, headers: { origin, cookie }, ...(payload ? { payload } : {}) });

    const m1 = await uploadApprovedImage(app, cookie, "#a33");
    const m2 = await uploadApprovedImage(app, cookie, "#3a3");
    const a = await call("POST", "", { mediaId: m1, caption: "Fox in the snow" });
    expect(a.statusCode).toBe(201);
    expect(a.json()).toMatchObject({ mediaId: m1, status: "APPROVED", caption: "Fox in the snow" });
    const b = (await call("POST", "", { mediaId: m2 })).json();
    expect((await call("POST", "", { mediaId: m1 })).statusCode).toBe(409);

    expect((await call("PATCH", "", { order: [b.id, a.json().id] })).statusCode).toBe(204);
    expect((await call("PATCH", `/${b.id}`, { caption: "Owl" })).statusCode).toBe(204);
    const list = (await call("GET", "")).json().items;
    expect(list.map((i: { mediaId: string; caption: string }) => [i.mediaId, i.caption])).toEqual([[m2, "Owl"], [m1, "Fox in the snow"]]);
    expect((await fetch(list[0].urls.thumb)).status).toBe(200);

    expect((await call("DELETE", `/${b.id}`)).statusCode).toBe(204);
    expect((await call("GET", "")).json().items).toHaveLength(1);
    expect((await fetch(list[0].urls.thumb)).status).toBeGreaterThanOrEqual(400);
    expect((await call("PATCH", "", { order: [b.id] })).statusCode).toBe(422);
  });

  it("refuses another illustrator's media and is not found for authors", async () => {
    const owner = await signedInUser(app, "ILLUSTRATOR");
    const media = await uploadApprovedImage(app, owner.cookie);
    const other = await signedInUser(app, "ILLUSTRATOR");
    expect((await app.inject({ method: "POST", url: "/api/v1/me/portfolio-items", headers: { origin, cookie: other.cookie }, payload: { mediaId: media } })).statusCode).toBe(404);
    const author = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: "/api/v1/me/portfolio-items", headers: { cookie: author.cookie } })).statusCode).toBe(404);
  });
});
