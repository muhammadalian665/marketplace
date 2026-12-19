import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInAdmin, signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("admin dashboard, user search and reference data (FR-ADMIN-01 to 03)", () => {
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

  it("reports every D-68 metric over a period, to administrators only", async () => {
    const admin = await signedInAdmin(app, db);
    const user = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: "/api/v1/admin/metrics", headers: { cookie: user.cookie } })).statusCode).toBe(403);
    const m = (await app.inject({ method: "GET", url: "/api/v1/admin/metrics?from=2026-01-01&to=2030-12-31", headers: { cookie: admin.cookie } })).json();
    expect(m).toMatchObject({
      period: { from: "2026-01-01", to: "2030-12-31" },
      community: { approvedIllustrators: expect.any(Number), authorsWithPublishedProject: expect.any(Number), newUsers: expect.any(Number) },
      invitationWithin14Days: { cohort: expect.any(Number) },
      reviews: { decided: expect.any(Number), pending: expect.any(Number) },
      matchedWithin60Days: { cohort: expect.any(Number) },
      matchedWithTwoWayMessages: { matched: expect.any(Number) },
      moderation: { openReports: expect.any(Number) },
      fairness: { threshold: 35 },
    });
    expect(m.community.newUsers).toBeGreaterThanOrEqual(2);
  });

  it("searches users and manages reference data, audited", async () => {
    const admin = await signedInAdmin(app, db);
    const user = await signedInUser(app, "ILLUSTRATOR");
    const found = (await app.inject({ method: "GET", url: `/api/v1/admin/users?q=${encodeURIComponent(user.email)}`, headers: { cookie: admin.cookie } })).json().items;
    expect(found).toEqual([expect.objectContaining({ id: user.userId, role: "ILLUSTRATOR", status: "ACTIVE" })]);

    const name = `Linocut ${Date.now()}`;
    const add = await app.inject({ method: "POST", url: "/api/v1/admin/reference/styles", headers: { origin, cookie: admin.cookie }, payload: { name } });
    expect(add.statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: "/api/v1/admin/reference/styles", headers: { origin, cookie: admin.cookie }, payload: { name } })).statusCode).toBe(409);
    const id = add.json().id;
    expect((await app.inject({ method: "GET", url: "/api/v1/reference/styles" })).json().items.some((s: { id: string }) => s.id === id)).toBe(true);
    expect((await app.inject({ method: "PATCH", url: `/api/v1/admin/reference/styles/${id}`, headers: { origin, cookie: admin.cookie }, payload: { active: false } })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/reference/styles" })).json().items.some((s: { id: string }) => s.id === id)).toBe(false);
    expect(await db.auditLog.count({ where: { targetId: id, actorId: admin.userId } })).toBe(2);
    await db.style.delete({ where: { id } });
  });
});
