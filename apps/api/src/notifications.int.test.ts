import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { DailyDigest, DeliverEmail, LocalEmailSender, MessageEmailRule, NotifyOnEvent, PrismaMessageEmailStore, PrismaNotificationStore } from "@ibm/modules/notifications";
import { systemClock } from "@ibm/shared";
import { DeadlineReminders, PrismaDeadlineReminderStore } from "@ibm/modules/projects";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("notifications: matrix, in-app list, email suppression and preferences, unread-message rule (FR-NOTIF-01 to 05)", () => {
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

  const store = () => new PrismaNotificationStore(db);
  const events = (aggregateId: string, type: string) =>
    db.outboxEvent.findMany({ where: { aggregateId, type }, orderBy: { occurredAt: "asc" } }).then((rows) => rows.map((r) => ({ id: r.id, type: r.type, payload: r.payload as Record<string, unknown> })));

  it("an invitation notifies the illustrator in-app and by email, once, unless switched off (FR-NOTIF-01, 03, 05)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const cand = (await invite(author.cookie, projectId, ill.userId)).json();
    const [event] = await events(cand.id, "InvitationSent");
    const notify = new NotifyOnEvent(store(), "http://web.test");
    const mailer = new LocalEmailSender();
    const deliver = new DeliverEmail(store(), mailer, systemClock);

    const jobs = await notify.handle(event!);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ userId: ill.userId, category: "candidacy_updates", subject: expect.stringContaining("invited you") });
    await notify.handle(event!);
    const list = (await app.inject({ method: "GET", url: "/api/v1/me/notifications", headers: { cookie: ill.cookie } })).json();
    expect(list.unread).toBe(1);
    expect(list.items[0]).toMatchObject({ type: "InvitationSent", link: "/my-applications", readAt: null });

    expect(await deliver.run(jobs[0]!)).toBe("SENT");
    expect(await deliver.run(jobs[0]!)).toBe("DUPLICATE");
    expect(mailer.sent).toHaveLength(1);

    expect((await app.inject({ method: "POST", url: "/api/v1/me/notifications/read", headers: { origin, cookie: ill.cookie } })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/api/v1/me/notifications", headers: { cookie: ill.cookie } })).json().unread).toBe(0);

    const prefs = await app.inject({ method: "PUT", url: "/api/v1/me/notification-preferences", headers: { origin, cookie: ill.cookie }, payload: { candidacy_updates: false, marketing: true } });
    expect(prefs.json()).toEqual({ candidacy_updates: false, message_emails: true, digests: true, marketing: true });
    expect(await db.marketingConsent.count({ where: { userId: ill.userId, granted: true } })).toBe(1);
    expect(await deliver.run({ ...jobs[0]!, key: `${jobs[0]!.key}:again` })).toBe("SUPPRESSED");
  });

  it("sends one unread-message email after the wait, none once read, none while muted (D-70, AC-FR-NOTIF-02-01)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: author.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    const say = async (text: string) => (await app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: ill.cookie, "idempotency-key": randomUUID() }, payload: { body: text } })).json();
    const rule = new MessageEmailRule(new PrismaMessageEmailStore(db), "http://web.test");

    const m1 = await say("one");
    await say("two");
    expect(await rule.shouldSchedule(c.id, author.userId)).toBe(true);
    const job = await rule.check(c.id, author.userId, m1.id);
    expect(job).toMatchObject({ userId: author.userId, category: "message_emails" });
    await rule.markSent(c.id, author.userId, new Date());
    expect(await rule.shouldSchedule(c.id, author.userId)).toBe(false);
    expect(await rule.check(c.id, author.userId, (await say("three")).id)).toBeNull();

    // Reading ends the cycle; the next unread message starts a new one, unless it is already read.
    const m4 = await say("four");
    await app.inject({ method: "PUT", url: `/api/v1/conversations/${c.id}/read-position`, headers: { origin, cookie: author.cookie }, payload: { messageId: m4.id } });
    expect(await rule.shouldSchedule(c.id, author.userId)).toBe(true);
    expect(await rule.check(c.id, author.userId, m4.id)).toBeNull();

    await db.conversationMute.create({ data: { conversationId: c.id, userId: author.userId } });
    expect(await rule.shouldSchedule(c.id, author.userId)).toBe(false);
  });

  it("reminds the author once when an OPEN project's deadline passes (FR-PROJ-06, 07, D-76)", async () => {
    const projectId = await project();
    await db.project.update({ where: { id: projectId }, data: { deadline: new Date(Date.now() - 2 * 86_400_000) } });
    const reminders = new DeadlineReminders(new PrismaDeadlineReminderStore(db));
    expect(await reminders.run(new Date())).toBeGreaterThanOrEqual(1);
    await reminders.run(new Date());
    const [event, ...more] = await events(projectId, "ProjectDeadlinePassed");
    expect(more).toHaveLength(0);
    const jobs = await new NotifyOnEvent(store(), "http://web.test").handle(event!);
    expect(jobs[0]).toMatchObject({ userId: author.userId, subject: expect.stringContaining("deadline") });
    const ill = await illustrator();
    expect((await invite(author.cookie, projectId, ill.userId)).statusCode).toBe(409);
  });

  it("sends an expired invitation by the daily digest, not at once (SDD 10.2)", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const cand = (await invite(author.cookie, projectId, ill.userId)).json();
    const fake = { id: randomUUID(), type: "InvitationExpired", payload: { candidacyId: cand.id, projectId } };
    expect(await new NotifyOnEvent(store(), "http://web.test").handle(fake)).toEqual([]);
    const jobs = await new DailyDigest(store(), "http://web.test").jobs(new Date());
    const mine = jobs.find((j) => j.userId === author.userId);
    expect(mine).toMatchObject({ category: "digests", key: expect.stringMatching(/^digest:/) });
    expect(mine!.text).toContain("expired");
  });
});
