import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInAdmin, signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("admin review queue (FR-MOD-01, FR-PROF-04, D-08)", () => {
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

  async function pending() {
    const u = await signedInUser(app, "ILLUSTRATOR");
    await db.illustratorProfile.upsert({ where: { userId: u.userId }, create: { userId: u.userId, reviewStatus: "PENDING_REVIEW" }, update: { reviewStatus: "PENDING_REVIEW" } });
    return u;
  }

  it("lists pending illustrators to administrators only; approve and reject are audited and announced", async () => {
    const admin = await signedInAdmin(app, db);
    const a = await pending();
    const b = await pending();
    const decide = (cookie: string, userId: string, body: object) =>
      app.inject({ method: "POST", url: `/api/v1/admin/review-queue/${userId}/decision`, headers: { origin, cookie }, payload: body });

    expect((await app.inject({ method: "GET", url: "/api/v1/admin/review-queue", headers: { cookie: a.cookie } })).statusCode).toBe(403);
    const list = (await app.inject({ method: "GET", url: "/api/v1/admin/review-queue", headers: { cookie: admin.cookie } })).json().items;
    expect(list.map((i: { userId: string }) => i.userId)).toEqual(expect.arrayContaining([a.userId, b.userId]));
    expect(list[0]).toMatchObject({ waitingHours: expect.any(Number), approvedImages: expect.any(Number) });

    expect((await decide(a.cookie, a.userId, { decision: "APPROVE" })).statusCode).toBe(403);
    expect((await decide(admin.cookie, a.userId, { decision: "APPROVE" })).json()).toMatchObject({ reviewStatus: "APPROVED" });
    expect((await decide(admin.cookie, a.userId, { decision: "APPROVE" })).statusCode).toBe(409);
    expect((await decide(admin.cookie, b.userId, { decision: "REJECT" })).statusCode).toBe(409);
    expect((await decide(admin.cookie, b.userId, { decision: "REJECT", reason: "Please add six finished spreads." })).json()).toMatchObject({ reviewStatus: "REJECTED", rejectionReason: "Please add six finished spreads." });

    expect(await db.auditLog.count({ where: { targetId: { in: [a.userId, b.userId] }, actorId: admin.userId } })).toBe(2);
    expect(await db.outboxEvent.count({ where: { type: "IllustratorReviewed", aggregateId: { in: [a.userId, b.userId] } } })).toBe(2);
    const own = (await app.inject({ method: "GET", url: "/api/v1/me/illustrator-profile", headers: { cookie: b.cookie } })).json();
    expect(own).toMatchObject({ reviewStatus: "REJECTED", rejectionReason: "Please add six finished spreads." });
  });
});
