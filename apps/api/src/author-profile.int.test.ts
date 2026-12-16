import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("/api/v1/me/author-profile", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("creates and reads an author profile; country must be a real code", async () => {
    const { cookie } = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: "/api/v1/me/author-profile", headers: { cookie } })).json()).toMatchObject({ bio: null, country: null, photoUrl: null });
    const put = await app.inject({ method: "PUT", url: "/api/v1/me/author-profile", headers: { origin, cookie }, payload: { bio: "I write bedtime stories.", country: "gb" } });
    expect(put.json()).toMatchObject({ bio: "I write bedtime stories.", country: "GB" });
    const bad = await app.inject({ method: "PUT", url: "/api/v1/me/author-profile", headers: { origin, cookie }, payload: { bio: null, country: "XX" } });
    expect(bad.statusCode).toBe(422);
  });

  it("is not found for illustrators and requires sign-in", async () => {
    const { cookie } = await signedInUser(app, "ILLUSTRATOR");
    expect((await app.inject({ method: "GET", url: "/api/v1/me/author-profile", headers: { cookie } })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/v1/me/author-profile" })).statusCode).toBe(401);
  });
});
