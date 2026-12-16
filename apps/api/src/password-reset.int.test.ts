import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { SecretBox } from "@ibm/platform";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("password reset over HTTP", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  const email = `prh-${Date.now()}@example.com`;
  const remoteAddress = `10.3.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, headers: { origin }, remoteAddress, payload });

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    await post("/api/v1/auth/register", { email, password: "violet-kite-harbour-9", displayName: "Reset", role: "ILLUSTRATOR" });
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("gives an identical 202 for known and unknown emails", async () => {
    const known = await post("/api/v1/auth/password-reset", { email });
    const unknown = await post("/api/v1/auth/password-reset", { email: `ghost-${Date.now()}@example.com` });
    expect(known.statusCode).toBe(202);
    expect(unknown.statusCode).toBe(202);
    expect(known.body).toBe(unknown.body);
  });

  it("confirms with the emailed token, then the new password signs in", async () => {
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    const ev = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: user.id, type: "identity.password-reset-requested" } });
    const token = new SecretBox(testConfig.SESSION_SECRET).open((ev.payload as { sealedToken: string }).sealedToken);
    expect((await post("/api/v1/auth/password-reset/confirm", { token, newPassword: "amber-lantern-meadow-4" })).statusCode).toBe(204);
    expect((await post("/api/v1/auth/sessions", { email, password: "amber-lantern-meadow-4" })).statusCode).toBe(201);
    expect((await post("/api/v1/auth/password-reset/confirm", { token, newPassword: "amber-lantern-meadow-4" })).statusCode).toBe(422);
  });
});
