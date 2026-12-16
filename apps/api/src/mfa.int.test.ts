import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { base32Decode, totpAt } from "@ibm/modules/identity/testing";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

export const currentCode = (secret: string) => totpAt(base32Decode(secret), Math.floor(Date.now() / 30000));

run("MFA enrollment over HTTP", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const email = `mfa-${Date.now()}@example.com`;
  const password = "violet-kite-harbour-9";
  const remoteAddress = `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  let cookie = "";
  let secret = "";
  let recoveryCodes: string[] = [];

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress, payload: { email, password, displayName: "Mfa", role: "AUTHOR" } });
    const r = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } });
    cookie = String(r.headers["set-cookie"]).split(";")[0]!;
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("enrolls with a valid code, returns 10 recovery codes once, and verifies the session", async () => {
    const start = await app.inject({ method: "POST", url: "/api/v1/me/mfa/enrollment", headers: { origin, cookie } });
    expect(start.statusCode).toBe(201);
    secret = start.json().secret;
    const { provisioningUri } = start.json();
    expect(provisioningUri).toContain(`secret=${secret}`);

    const bad = await app.inject({ method: "POST", url: "/api/v1/me/mfa/enrollment/confirmation", headers: { origin, cookie }, payload: { code: "000000" } });
    expect(bad.statusCode).toBe(422);

    const ok = await app.inject({ method: "POST", url: "/api/v1/me/mfa/enrollment/confirmation", headers: { origin, cookie }, payload: { code: currentCode(secret) } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().recoveryCodes).toHaveLength(10);
    recoveryCodes = ok.json().recoveryCodes;
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } })).json().mfaVerified).toBe(true);

    const again = await app.inject({ method: "POST", url: "/api/v1/me/mfa/enrollment", headers: { origin, cookie } });
    expect(again.statusCode).toBe(409);
  });

  it("requires the MFA step after the next sign-in; recovery codes work once", async () => {
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    const first = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } });
    expect(first.json().mfaRequired).toBe(true);
    const c2 = String(first.headers["set-cookie"]).split(";")[0]!;

    // Before the step: /me works, other protected routes are refused.
    expect((await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie: c2 } })).json().mfaVerified).toBe(false);
    expect((await app.inject({ method: "GET", url: "/api/v1/auth/sessions", headers: { cookie: c2 } })).statusCode).toBe(403);

    // Recovery code: works once.
    const codes = await db.mfaRecoveryCode.count({ where: { userId: user.id, usedAt: null } });
    expect(codes).toBe(10);
    const enrollCodes = recoveryCodes;
    const step = (cookie: string, payload: object) => app.inject({ method: "POST", url: "/api/v1/auth/sessions/current/mfa", headers: { origin, cookie }, payload });
    expect((await step(c2, { recoveryCode: enrollCodes[0] })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/auth/sessions", headers: { cookie: c2 } })).statusCode).toBe(200);

    const third = String((await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } })).headers["set-cookie"]).split(";")[0]!;
    expect((await step(third, { recoveryCode: enrollCodes[0] })).statusCode).toBe(422);
    expect((await step(third, { code: currentCode(secret) })).statusCode).toBe(204);
  });
});
