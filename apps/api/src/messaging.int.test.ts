import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { uuidv7 } from "@ibm/shared";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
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
  it("an invitation's opening message is the conversation's first message (FR-CAND-02)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const res = await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/invitations`, headers: { origin, cookie: author.cookie }, payload: { illustratorId: ill.userId, message: "  Your foxes are perfect for this.  " } });
    expect(res.statusCode).toBe(201);
    const c = await conversationFor(ill.cookie, projectId);
    expect(c).toMatchObject({ unreadCount: 1, lastMessage: { body: "Your foxes are perfect for this.", senderId: author.userId } });
    expect((await send(author.cookie, c.id, "Hello?")).statusCode).toBe(409);
  });

  it("mutes per participant; a blocked author can neither message nor invite the illustrator (FR-MSG-07, D-21)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = await conversationFor(author.cookie, projectId);
    const get = async (cookie: string) => (await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}`, headers: { cookie } })).json();

    expect((await app.inject({ method: "PUT", url: `/api/v1/conversations/${c.id}/mute`, headers: { origin, cookie: author.cookie } })).statusCode).toBe(204);
    expect((await get(author.cookie)).muted).toBe(true);
    expect((await get(ill.cookie)).muted).toBe(false);
    await app.inject({ method: "DELETE", url: `/api/v1/conversations/${c.id}/mute`, headers: { origin, cookie: author.cookie } });
    expect((await get(author.cookie)).muted).toBe(false);

    expect((await app.inject({ method: "POST", url: "/api/v1/blocks", headers: { origin, cookie: author.cookie }, payload: { authorId: author.userId } })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/v1/blocks", headers: { origin, cookie: ill.cookie }, payload: { authorId: ill.userId } })).statusCode).toBe(422);
    expect((await app.inject({ method: "POST", url: "/api/v1/blocks", headers: { origin, cookie: ill.cookie }, payload: { authorId: author.userId } })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/blocks", headers: { cookie: ill.cookie } })).json().items).toEqual([{ userId: author.userId, name: expect.any(String) }]);
    expect((await send(author.cookie, c.id, "Hello?")).statusCode).toBe(409);
    expect((await get(author.cookie)).canSend).toBe(false);
    const other = await project();
    expect((await invite(author.cookie, other, ill.userId)).statusCode).toBe(422);

    expect((await app.inject({ method: "DELETE", url: `/api/v1/blocks/${author.userId}`, headers: { origin, cookie: ill.cookie } })).statusCode).toBe(204);
    expect((await send(author.cookie, c.id, "Hello again")).statusCode).toBe(201);
  });

  it("closing a project closes open candidacies and makes conversations read-only (FR-PROJ-05, FR-MSG-05)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const close = (cookie: string, reason: string) => app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/closure`, headers: { origin, cookie }, payload: { reason } });

    expect((await close(author.cookie, "COMPLETED")).statusCode).toBe(409);
    expect((await close(author.cookie, "ACCOUNT_DELETED")).statusCode).toBe(422);
    expect((await close((await signedInUser(app, "AUTHOR")).cookie, "CLOSED_WITHOUT_MATCH")).statusCode).toBe(404);
    const res = await close(author.cookie, "CLOSED_WITHOUT_MATCH");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "CLOSED", closeReason: "CLOSED_WITHOUT_MATCH", closedCandidacies: 1 });

    const mine = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies", headers: { cookie: ill.cookie } })).json().items;
    expect(mine.find((c: { projectId: string }) => c.projectId === projectId).status).toBe("CLOSED_BY_PROJECT");
    const c = await conversationFor(ill.cookie, projectId);
    expect(c.readOnly).toBe(true);
    expect((await send(ill.cookie, c.id, "Hello?")).statusCode).toBe(409);
    expect((await close(author.cookie, "CLOSED_WITHOUT_MATCH")).statusCode).toBe(409);
    expect(await db.outboxEvent.count({ where: { type: "CandidacyClosedByProject", payload: { path: ["projectId"], equals: projectId } } })).toBe(1);
  });

  it("sends up to 3 of the sender's screened images; only participants get a short signed link (FR-MSG-04, D-37)", async () => {
    const storage = new S3ObjectStorage(storageConfigFrom(testConfig));
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = await conversationFor(ill.cookie, projectId);
    async function image(ownerId: string, status: "APPROVED" | "PENDING_SCAN" = "APPROVED") {
      const id = uuidv7();
      const key = `attachment/${id}/test/public_1600.webp`;
      await storage.put("attachments", key, Buffer.from("fake-webp"), "image/webp");
      await db.mediaAsset.create({ data: { id, ownerId, purpose: "ATTACHMENT", status, quarantineKey: `q/${id}`, declaredBytes: 9 } });
      await db.mediaVariant.create({ data: { id: uuidv7(), mediaAssetId: id, kind: "PUBLIC_1600", storageKey: key, width: 10, height: 10, bytes: 9 } });
      return id;
    }
    const sendWith = (ids: string[], body = "") =>
      app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie, "idempotency-key": randomUUID() }, payload: { body, attachmentIds: ids } });

    const mine = [await image(ill.userId), await image(ill.userId)];
    const sent = await sendWith(mine);
    expect(sent.statusCode).toBe(201);
    expect(sent.json().attachments).toHaveLength(2);
    expect((await sendWith(mine)).statusCode).toBe(422);
    expect((await sendWith([await image(author.userId)])).statusCode).toBe(422);
    expect((await sendWith([await image(ill.userId, "PENDING_SCAN")])).statusCode).toBe(422);
    expect((await sendWith([uuidv7(), uuidv7(), uuidv7(), uuidv7()])).statusCode).toBe(422);

    const att = sent.json().attachments[0].id;
    const link = await app.inject({ method: "GET", url: `/api/v1/attachments/${att}/url`, headers: { cookie: author.cookie } });
    expect(link.statusCode).toBe(200);
    expect(await (await fetch(link.json().url)).text()).toBe("fake-webp");
    const stranger = await illustrator();
    expect((await app.inject({ method: "GET", url: `/api/v1/attachments/${att}/url`, headers: { cookie: stranger.cookie } })).statusCode).toBe(404);
    const page = (await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}/messages`, headers: { cookie: author.cookie } })).json();
    expect(page.items[0].attachments).toHaveLength(2);
  });

  it("pushes new messages to the other participant without a refresh and replays after Last-Event-ID (AC-FR-MSG-03-01)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = await conversationFor(ill.cookie, projectId);
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();

    async function nextEvents(lastEventId: string | null, count: number, act: () => Promise<unknown>): Promise<{ id: string; body: string }[]> {
      const ctrl = new AbortController();
      const res = await fetch(`${base}/api/v1/stream`, { headers: { cookie: author.cookie, ...(lastEventId ? { "last-event-id": lastEventId } : {}) }, signal: ctrl.signal });
      expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
      const reader = res.body!.getReader();
      const events: { id: string; body: string }[] = [];
      let buffer = "";
      await act();
      const deadline = Date.now() + 5000;
      while (events.length < count && Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += new TextDecoder().decode(value);
        let i: number;
        while ((i = buffer.indexOf("\n\n")) >= 0) {
          const chunk = buffer.slice(0, i);
          buffer = buffer.slice(i + 2);
          const id = /^id: (.+)$/m.exec(chunk)?.[1];
          const data = /^data: (.+)$/m.exec(chunk)?.[1];
          if (id && data) events.push({ id, body: JSON.parse(data).body });
        }
      }
      ctrl.abort();
      return events;
    }

    const live = await nextEvents(null, 1, () => send(ill.cookie, c.id, "Live hello"));
    expect(live.map((e) => e.body)).toEqual(["Live hello"]);

    await send(ill.cookie, c.id, "Missed one");
    await send(ill.cookie, c.id, "Missed two");
    const replayed = await nextEvents(live[0]!.id, 2, async () => undefined);
    expect(replayed.map((e) => e.body)).toEqual(["Missed one", "Missed two"]);
  });
});
