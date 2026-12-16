import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { SecretBox } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("POST /api/v1/auth/register", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const email = `api-${Date.now()}@example.com`;
  const post = (payload: unknown, remoteAddress = ip) =>
    app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, payload: payload as object, remoteAddress });

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("creates an account (201)", async () => {
    const res = await post({ email, password: "violet-kite-harbour-9", displayName: "Api Test", role: "ILLUSTRATOR" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ emailVerificationRequired: true });
  });

  it("refuses a registered email with 409 (D-88)", async () => {
    const res = await post({ email, password: "violet-kite-harbour-9", displayName: "Again", role: "AUTHOR" });
    expect(res.statusCode).toBe(409);
    expect(res.json().detail).toContain("already registered");
  });

  it("returns field errors for bad input and refuses ADMINISTRATOR self-registration", async () => {
    const res = await post({ email: "not-an-email", password: "x", displayName: "", role: "ADMINISTRATOR" });
    expect(res.statusCode).toBe(422);
    expect(res.json().errors.map((e: { field: string }) => e.field).sort()).toEqual(["displayName", "email", "role"]);
  });

  it("rate-limits to 5 registrations per IP per hour (SAD 15)", async () => {
    const other = `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await post({ email: "bad" }, other)).statusCode);
    expect(codes.slice(0, 5)).toEqual([422, 422, 422, 422, 422]);
    expect(codes[5]).toBe(429);
  });

  it("verifies the email with the emailed token, once (FR-AUTH-02)", async () => {
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    const ev = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: user.id, type: "identity.email-verification-requested" } });
    const raw = new SecretBox(testConfig.SESSION_SECRET).open((ev.payload as { sealedToken: string }).sealedToken);
    const verify = (token: string) => app.inject({ method: "POST", url: "/api/v1/auth/verify-email", headers: { origin }, payload: { token } });
    expect((await verify(raw)).statusCode).toBe(204);
    expect((await verify(raw)).statusCode).toBe(422);
  });
});
