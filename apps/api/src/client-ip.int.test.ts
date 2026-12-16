import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("client IP for rate limits", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  beforeAll(async () => {
    app = await createApp({ config: { ...testConfig, TRUST_PROXY_HOPS: 1 }, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("cannot be spoofed by prepending X-Forwarded-For entries (SAD 15)", async () => {
    const lbIp = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      // The client invents a new address each time; the load balancer appends the real one.
      const res = await app.inject({
        method: "POST", url: "/api/v1/auth/register", payload: { email: "bad" },
        headers: { origin: testConfig.PUBLIC_WEB_URL, "x-forwarded-for": `203.0.113.${i}, ${lbIp}` },
      });
      codes.push(res.statusCode);
    }
    expect(codes[5]).toBe(429);
  });
});
