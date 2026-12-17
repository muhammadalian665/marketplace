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

run("messaging: conversations, messages, follow-up rule, read positions (FR-MSG-01 to 06)", () => {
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

  const send = (cookie: string, id: string, text: string, key: string = randomUUID()) =>
    app.inject({ method: "POST", url: `/api/v1/conversations/${id}/messages`, headers: { origin, cookie, "idempotency-key": key }, payload: { body: text } });
  const conversations = async (cookie: string) => (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie } })).json();
  const conversationFor = async (cookie: string, projectId: string) => (await conversations(cookie)).items.find((c: { projectId: string }) => c.projectId === projectId);

  it("opens one conversation per invitation and blocks the author's follow-up until the invitee replies (FR-MSG-01, AC-FR-MSG-02-01)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const inv = (await invite(author.cookie, projectId, ill.userId)).json();

    const c = await conversationFor(author.cookie, projectId);
    expect(c).toMatchObject({ me: "AUTHOR", otherParty: { userId: ill.userId }, readOnly: false, canSend: true, unreadCount: 0 });
    expect((await conversationFor(ill.cookie, projectId)).id).toBe(c.id);

    expect((await send(author.cookie, c.id, "Hello! Would you like to illustrate this?")).statusCode).toBe(201);
    const blocked = await send(author.cookie, c.id, "Just checking in");
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().detail).toMatch(/reply/);
    expect((await conversationFor(author.cookie, projectId)).canSend).toBe(false);

    expect((await conversationFor(ill.cookie, projectId)).unreadCount).toBe(1);
    expect((await send(ill.cookie, c.id, "Tell me more about the style")).statusCode).toBe(201);
    expect((await send(author.cookie, c.id, "Watercolour, soft palette")).statusCode).toBe(201);
    expect((await send(author.cookie, c.id, "And 32 pages")).statusCode).toBe(201);

    // Revoking ends the candidacy; the conversation is kept but read-only (D-33).
    expect((await revoke(author.cookie, inv.pendingInvitation.id)).statusCode).toBe(200);
    expect((await send(ill.cookie, c.id, "Still there?")).statusCode).toBe(409);
    expect((await conversationFor(ill.cookie, projectId)).readOnly).toBe(true);
  });

  it("pages messages newest first, dedupes retries and keeps read positions private and forward-only (FR-MSG-03, FR-MSG-06)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: { message: "Hi" } });
    const c = await conversationFor(ill.cookie, projectId);

    const key = randomUUID();
    const first = (await send(ill.cookie, c.id, "  one  ", key)).json();
    expect(first.body).toBe("one");
    expect((await send(ill.cookie, c.id, "one", key)).json().id).toBe(first.id);
    const second = (await send(ill.cookie, c.id, "two")).json();
    const third = (await send(ill.cookie, c.id, "three")).json();

    expect((await send(ill.cookie, c.id, "   ")).statusCode).toBe(422);
    expect((await send(ill.cookie, c.id, "x".repeat(5001))).statusCode).toBe(422);
    expect((await app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie }, payload: { body: "no key" } })).statusCode).toBe(422);

    const page1 = (await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}/messages?limit=2`, headers: { cookie: author.cookie } })).json();
    expect(page1.items.map((m: { body: string }) => m.body)).toEqual(["three", "two"]);
    const page2 = (await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}/messages?limit=2&before=${page1.nextCursor}`, headers: { cookie: author.cookie } })).json();
    expect(page2.items.map((m: { body: string }) => m.body)).toEqual(["one"]);
    expect(page2.nextCursor).toBeNull();

    expect((await conversationFor(author.cookie, projectId)).unreadCount).toBe(3);
    const read = (messageId: string) =>
      app.inject({ method: "PUT", url: `/api/v1/conversations/${c.id}/read-position`, headers: { origin, cookie: author.cookie }, payload: { messageId } });
    expect((await read(second.id)).statusCode).toBe(204);
    expect((await conversationFor(author.cookie, projectId)).unreadCount).toBe(1);
    await read(first.id);
    expect((await conversationFor(author.cookie, projectId)).unreadCount).toBe(1);
    await read(third.id);
    expect((await conversations(author.cookie)).items.find((x: { id: string }) => x.id === c.id).unreadCount).toBe(0);
    expect((await conversationFor(ill.cookie, projectId)).unreadCount).toBe(0);

    const stranger = await illustrator();
    expect((await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}/messages`, headers: { cookie: stranger.cookie } })).statusCode).toBe(404);
    expect((await send(stranger.cookie, c.id, "hi")).statusCode).toBe(404);
  });
});
