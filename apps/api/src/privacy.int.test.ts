import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("privacy: account deletion request and cancellation (FR-PRIV-02, D-62, D-89)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const password = "violet-kite-harbour-9";

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  async function user() {
    const remoteAddress = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const email = `privacy-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    const reg = await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress, payload: { email, password, displayName: "Private Person", role: "AUTHOR" } });
    const signIn = () => app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } });
    const cookie = String((await signIn()).headers["set-cookie"]).split(";")[0]!;
    return { userId: reg.json().userId as string, cookie, signIn };
  }

  it("a voluntary deletion deactivates at once, allows sign-in to cancel within 30 days", async () => {
    const u = await user();
    const res = await app.inject({ method: "POST", url: "/api/v1/me/deletion-request", headers: { origin, cookie: u.cookie }, payload: {} });
    expect(res.statusCode).toBe(201);
    const days = (new Date(res.json().scheduledFor).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe("PENDING_DELETION");
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie: u.cookie } })).statusCode).toBe(401);

    const again = await u.signIn();
    expect(again.statusCode).toBe(201);
    expect(again.json()).toMatchObject({ pendingDeletion: true });
    const cookie = String(again.headers["set-cookie"]).split(";")[0]!;
    expect((await app.inject({ method: "GET", url: "/api/v1/me/deletion-request", headers: { cookie } })).json()).toMatchObject({ isErasureRequest: false });
    expect((await app.inject({ method: "DELETE", url: "/api/v1/me/deletion-request", headers: { origin, cookie } })).statusCode).toBe(204);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe("ACTIVE");
    expect((await app.inject({ method: "DELETE", url: "/api/v1/me/deletion-request", headers: { origin, cookie } })).statusCode).toBe(404);
  });

  it("an erasure request blocks sign-in", async () => {
    const u = await user();
    expect((await app.inject({ method: "POST", url: "/api/v1/me/deletion-request", headers: { origin, cookie: u.cookie }, payload: { erasure: true } })).statusCode).toBe(201);
    expect((await u.signIn()).statusCode).toBeGreaterThanOrEqual(400);
  });
});
