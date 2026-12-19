import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("non-functional: message delivery and idempotency (NFR-MSG-01, NFR-REL-04)", () => {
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

  it("NFR-MSG-01: 95% of 50 messages reach the other participant's open stream within 5 seconds", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: ill.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/v1/stream`, { headers: { cookie: author.cookie }, signal: ctrl.signal });
    const reader = res.body!.getReader();
    const sentAt = new Map<string, number>();
    const latencies: number[] = [];
    let buffer = "";
    const reading = (async () => {
      while (latencies.length < 50) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += new TextDecoder().decode(value);
        let i: number;
        while ((i = buffer.indexOf("\n\n")) >= 0) {
          const data = /^data: (.+)$/m.exec(buffer.slice(0, i))?.[1];
          buffer = buffer.slice(i + 2);
          if (!data) continue;
          const body = JSON.parse(data).body as string;
          const t = sentAt.get(body);
          if (t !== undefined) latencies.push(Date.now() - t);
        }
      }
    })();
    for (let n = 0; n < 50; n++) {
      const body = `probe ${n}`;
      sentAt.set(body, Date.now());
      await fetch(`${base}/api/v1/conversations/${c.id}/messages`, { method: "POST", headers: { origin, cookie: ill.cookie, "content-type": "application/json", "idempotency-key": randomUUID() }, body: JSON.stringify({ body }) });
      await new Promise((r) => setTimeout(r, 100));
    }
    await Promise.race([reading, new Promise((r) => setTimeout(r, 10_000))]);
    ctrl.abort();
    const sorted = [...latencies].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(0.95 * sorted.length)] ?? Infinity;
    console.log(`NFR-MSG-01 delivered ${latencies.length}/50, p50 ${sorted[Math.floor(sorted.length / 2)]} ms, p95 ${p95} ms`);
    expect(latencies.length).toBeGreaterThanOrEqual(48);
    expect(p95).toBeLessThanOrEqual(5000);
  });

  it("NFR-REL-04: retried requests create no duplicate messages, candidacies or conversations (emails: notifications suite)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const apply = () => app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    expect((await apply()).statusCode).toBe(201);
    expect((await apply()).statusCode).toBe(409);
    expect(await db.candidacy.count({ where: { projectId, illustratorId: ill.userId } })).toBe(1);
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: ill.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    const key = randomUUID();
    const send = () => app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie, "idempotency-key": key }, payload: { body: "once only" } });
    const [a, b] = await Promise.all([send(), send()]);
    expect(a.json().id).toBe(b.json().id);
    expect(await db.message.count({ where: { conversationId: c.id, body: "once only" } })).toBe(1);
    expect(await db.conversation.count({ where: { projectId, illustratorId: ill.userId } })).toBe(1);
  });
});
