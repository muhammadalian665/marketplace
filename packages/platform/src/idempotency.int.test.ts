import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import { beginIdempotent, completeIdempotent, hashRequest } from "./idempotency.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("idempotency (integration)", () => {
  const db = createPrismaClient();
  afterAll(() => db.$disconnect());
  const h = hashRequest("POST", "/candidacies/x/selection", { a: 1 });

  it("claims once, reports in-progress, then replays the stored result", async () => {
    const userId = uuidv7();
    const now = new Date("2026-12-16T10:00:00Z");
    const [a, b] = await Promise.all([beginIdempotent(db, userId, "k1", h, now), beginIdempotent(db, userId, "k1", h, now)]);
    expect([a.kind, b.kind].sort()).toEqual(["in_progress", "new"]);
    await completeIdempotent(db, userId, "k1", 200, { ok: true });
    expect(await beginIdempotent(db, userId, "k1", h, now)).toEqual({ kind: "replay", statusCode: 200, body: { ok: true } });
  });

  it("flags a reused key with a different body, and frees keys after 24 hours", async () => {
    const userId = uuidv7();
    const now = new Date("2026-12-16T10:00:00Z");
    await beginIdempotent(db, userId, "k2", h, now);
    await completeIdempotent(db, userId, "k2", 201, {});
    expect((await beginIdempotent(db, userId, "k2", hashRequest("POST", "/x", { a: 2 }), now)).kind).toBe("mismatch");
    expect((await beginIdempotent(db, userId, "k2", h, new Date(now.getTime() + 25 * 3600_000))).kind).toBe("new");
  });
});
