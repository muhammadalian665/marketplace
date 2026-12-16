import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import { hitRateLimit, windowStart } from "./rate-limit.js";

describe("windowStart", () => {
  it("aligns to the window", () => {
    expect(windowStart(new Date("2026-12-16T10:07:30Z"), 900)).toEqual(new Date("2026-12-16T10:00:00Z"));
  });
});

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("hitRateLimit (integration)", () => {
  const db = createPrismaClient();
  afterAll(() => db.$disconnect());

  it("allows up to the limit, then refuses, and counts concurrent hits exactly", async () => {
    const bucket = `test:${uuidv7()}`;
    const now = new Date("2026-12-16T10:07:30Z");
    const results = await Promise.all(Array.from({ length: 5 }, () => hitRateLimit(db, bucket, { limit: 3, windowSeconds: 900 }, now)));
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    const last = await hitRateLimit(db, bucket, { limit: 3, windowSeconds: 900 }, now);
    expect(last).toMatchObject({ allowed: false, remaining: 0, resetSeconds: 450 });
    await db.$executeRaw`DELETE FROM rate_limit_counters WHERE bucket = ${bucket}`;
  });
});
