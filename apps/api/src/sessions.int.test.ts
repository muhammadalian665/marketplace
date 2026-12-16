import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("sessions over HTTP", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const email = `sess-${Date.now()}@example.com`;
  const password = "violet-kite-harbour-9";
  const remoteAddress = `10.5.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress, payload: { email, password, displayName: "Sess", role: "AUTHOR" } });
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("signs in, reads /me with the cookie, signs out, and /me becomes 401", async () => {
    const signIn = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } });
    expect(signIn.statusCode).toBe(201);
    const setCookie = String(signIn.headers["set-cookie"]);
    expect(setCookie).toMatch(/^__Host-session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Expires=/);
    const cookie = setCookie.split(";")[0]!;

    const me = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ role: "AUTHOR", emailVerified: false });

    const out = await app.inject({ method: "DELETE", url: "/api/v1/auth/sessions/current", headers: { origin, cookie } });
    expect(out.statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } })).statusCode).toBe(401);
  });

  it("returns 401 problem for a wrong password and for /me without a cookie", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password: "nope-nope-nope" } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().detail).toBe("Email or password is incorrect.");
    expect((await app.inject({ method: "GET", url: "/api/v1/me" })).statusCode).toBe(401);
  });
});
