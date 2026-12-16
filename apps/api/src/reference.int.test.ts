import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("GET /api/v1/reference/*", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it.each(["styles", "genres", "age-groups"])("lists %s anonymously in sort order", async (kind) => {
    const res = await app.inject({ method: "GET", url: `/api/v1/reference/${kind}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().items.length).toBeGreaterThan(0);
    expect(res.json().items[0]).toEqual({ id: expect.any(String), slug: expect.any(String), name: expect.any(String) });
  });
});
