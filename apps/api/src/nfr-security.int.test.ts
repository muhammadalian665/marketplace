import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInAdmin, signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("non-functional: security and abuse controls (NFR-SEC-01, 02, 03, 05)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string };

  async function project(visibility: "PUBLIC" | "PRIVATE" = "PUBLIC"): Promise<string> {
    const p = (
      await app.inject({
        method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie },
        payload: {
          title: "The Whispering Library", publicSummary: "Books that whisper their stories to anyone who listens.", brief: "SECRET: a library at night, books fluttering like birds.",
          ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
          budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" }, deadline: inDays(90), visibility,
        },
      })
    ).json();
    await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie: author.cookie } });
    return p.id;
  }

  async function illustrator(approved = true) {
    const u = await signedInUser(app, "ILLUSTRATOR");
    await db.user.update({ where: { id: u.userId }, data: { emailVerifiedAt: new Date() } });
    if (approved)
      await db.illustratorProfile.upsert({ where: { userId: u.userId }, create: { userId: u.userId, reviewStatus: "APPROVED" }, update: { reviewStatus: "APPROVED" } });
    return u;
  }

  const invite = (cookie: string, projectId: string, illustratorId: string) =>
    app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/invitations`, headers: { origin, cookie }, payload: { illustratorId } });
  const answer = (cookie: string, invitationId: string, verb: "acceptance" | "decline") =>
    app.inject({ method: "POST", url: `/api/v1/invitations/${invitationId}/${verb}`, headers: { origin, cookie } });
  const revoke = (cookie: string, invitationId: string) => app.inject({ method: "DELETE", url: `/api/v1/invitations/${invitationId}`, headers: { origin, cookie } });

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const [style, genre, ageGroup] = await Promise.all([db.style.findFirstOrThrow(), db.genre.findFirstOrThrow(), db.ageGroup.findFirstOrThrow()]);
    ref = { styleId: style.id, genreId: genre.id, ageGroupId: ageGroup.id };
    author = await signedInUser(app, "AUTHOR");
    await db.user.update({ where: { id: author.userId }, data: { emailVerifiedAt: new Date() } });
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("NFR-SEC-01: Argon2id hashes, httpOnly Secure SameSite host cookie, administrator MFA enforced", async () => {
    const remoteAddress = "10.77.1.1";
    const email = `nfr-${Date.now()}@example.com`;
    await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress, payload: { email, password: "violet-kite-harbour-9", displayName: "Nfr", role: "AUTHOR" } });
    const signIn = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password: "violet-kite-harbour-9" } });
    const cookie = String(signIn.headers["set-cookie"]);
    expect(cookie).toMatch(/^__Host-session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=(Lax|Strict)/i);
    expect(cookie).toMatch(/Path=\//);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).passwordHash).toMatch(/^\$argon2id\$/);

    const admin = await signedInAdmin(app, db);
    await db.session.updateMany({ where: { userId: admin.userId }, data: { mfaVerified: false } });
    expect((await app.inject({ method: "GET", url: "/api/v1/admin/metrics", headers: { cookie: admin.cookie } })).statusCode).toBeGreaterThanOrEqual(401);
  });

  it("NFR-SEC-03: security headers on every response, HSTS included", async () => {
    const r = await app.inject({ method: "GET", url: "/api/v1/reference/styles" });
    expect(r.headers["strict-transport-security"]).toMatch(/max-age=31536000/);
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
    // State-changing requests from another origin are refused (CSRF, SAD 14).
    expect((await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin: "https://evil.example" }, payload: {} })).statusCode).toBe(403);
  });

  it("NFR-SEC-02: guessing another user's ids never grants access", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const cand = (await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} })).json();
    const conv = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: ill.cookie } })).json().items[0];
    const exportId = (await app.inject({ method: "POST", url: "/api/v1/me/data-exports", headers: { origin, cookie: author.cookie } })).json().id;
    const intruder = await illustrator();
    const otherAuthor = await signedInUser(app, "AUTHOR");
    const probes: [string, string, string, object?][] = [
      ["GET", `/api/v1/projects/${projectId}/candidacies`, otherAuthor.cookie],
      ["PATCH", `/api/v1/projects/${projectId}`, otherAuthor.cookie, { title: "Mine now" }],
      ["POST", `/api/v1/projects/${projectId}/closure`, otherAuthor.cookie, { reason: "CLOSED_WITHOUT_MATCH" }],
      ["POST", `/api/v1/candidacies/${cand.id}/selection`, otherAuthor.cookie],
      ["POST", `/api/v1/candidacies/${cand.id}/withdrawal`, intruder.cookie],
      ["GET", `/api/v1/conversations/${conv.id}/messages`, intruder.cookie],
      ["GET", `/api/v1/conversations/${conv.id}`, otherAuthor.cookie],
      ["GET", `/api/v1/me/data-exports/${exportId}`, otherAuthor.cookie],
      ["GET", `/api/v1/projects/${projectId}/versions`, intruder.cookie],
      ["GET", "/api/v1/admin/users", intruder.cookie],
      ["GET", "/api/v1/admin/reports", otherAuthor.cookie],
    ];
    for (const [method, url, cookie, payload] of probes) {
      const r = await app.inject({ method: method as "GET", url, headers: { origin, cookie }, ...(payload ? { payload } : {}) });
      expect([401, 403, 404], `${method} ${url} -> ${r.statusCode}`).toContain(r.statusCode);
    }
    expect((await app.inject({ method: "GET", url: `/api/v1/conversations/${conv.id}/messages` })).statusCode).toBe(401);
  });

  it("NFR-SEC-05: rate limits on registration, sign-in, messages, reports and project creation", async () => {
    const ip = `10.88.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const codes: number[] = [];
    for (let i = 0; i < 6; i++)
      codes.push((await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress: ip, payload: { email: `rl-${Date.now()}-${i}@example.com`, password: "violet-kite-harbour-9", displayName: "Rl", role: "AUTHOR" } })).statusCode);
    expect(codes.slice(0, 5).every((c) => c < 400)).toBe(true);
    expect(codes[5]).toBe(429);

    const victim = await signedInUser(app, "AUTHOR");
    let signInCode = 0;
    for (let i = 0; i < 11; i++)
      signInCode = (await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress: `10.99.${i}.1`, payload: { email: victim.email, password: "wrong-password-xx" } })).statusCode;
    expect(signInCode).toBe(429);

    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: ill.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    let msgCode = 0;
    for (let i = 0; i < 61; i++)
      msgCode = (await app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie, "idempotency-key": randomUUID() }, payload: { body: `m${i}` } })).statusCode;
    expect(msgCode).toBe(429);

    let reportCode = 0;
    for (let i = 0; i < 21; i++)
      reportCode = (await app.inject({ method: "POST", url: "/api/v1/reports", headers: { origin, cookie: ill.cookie }, payload: { targetType: "PROJECT", targetId: projectId, reason: "spam" } })).statusCode;
    expect(reportCode).toBe(429);

    const creator = await signedInUser(app, "AUTHOR");
    await db.user.update({ where: { id: creator.userId }, data: { emailVerifiedAt: new Date() } });
    const saved = author;
    author = creator;
    const created: number[] = [];
    for (let i = 0; i < 11; i++)
      created.push((await app.inject({ method: "POST", url: "/api/v1/projects", headers: { origin, cookie: creator.cookie }, payload: {
        title: `The Limit Test Book ${i}`, publicSummary: "Books that whisper their stories to anyone who listens.", brief: "SECRET: a library at night, books fluttering like birds.", ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
        budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" }, deadline: inDays(90), visibility: "PUBLIC" } })).statusCode);
    author = saved;
    expect(created.slice(0, 10), JSON.stringify(created)).toEqual(Array(10).fill(201));
    expect(created[10]).toBe(429);
  });
});
