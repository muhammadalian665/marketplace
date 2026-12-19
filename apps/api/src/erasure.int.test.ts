import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import { systemClock } from "@ibm/shared";
import { AccountErasure, CandidacyDeletionEffects, PrismaErasureStore, userIdHash } from "@ibm/modules/privacy";
import { Candidacies, CloseProject, PrismaCandidacyStore, PrismaSelectionUnitOfWork, Selections } from "@ibm/modules/candidacy";
import { ProjectLookup, PrismaProjectsStore } from "@ibm/modules/projects";
import { PrismaIdentityStore, PublicAccounts } from "@ibm/modules/identity";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("privacy: account erasure job (FR-PRIV-02, AC-FR-PRIV-02-01, D-63, D-67)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string; email?: string };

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

  function erasure() {
    const uow = new PrismaSelectionUnitOfWork(db);
    const store = new PrismaCandidacyStore(db);
    const candidacies = new Candidacies(store, new ProjectLookup(new PrismaProjectsStore(db)), { isApproved: async () => true }, new PublicAccounts(new PrismaIdentityStore(db)), systemClock);
    const effects = new CandidacyDeletionEffects(new CloseProject(uow, systemClock), new Selections(store, uow, systemClock), candidacies);
    return new AccountErasure(new PrismaErasureStore(db), effects, { delete: async () => undefined }, systemClock);
  }

  it("erasing an author closes their projects, keeps messages under 'Deleted user' and logs the hashed id", async () => {
    const owner = await signedInUser(app, "AUTHOR");
    await db.user.update({ where: { id: owner.userId }, data: { emailVerifiedAt: new Date() } });
    const saved = author;
    author = owner;
    const projectId = await project();
    author = saved;
    const ill = await illustrator();
    await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} });
    const c = (await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie: owner.cookie } })).json().items.find((x: { projectId: string }) => x.projectId === projectId);
    await app.inject({ method: "POST", url: `/api/v1/conversations/${c.id}/messages`, headers: { origin, cookie: owner.cookie, "idempotency-key": randomUUID() }, payload: { body: "Thanks for applying!" } });

    expect((await app.inject({ method: "POST", url: "/api/v1/me/deletion-request", headers: { origin, cookie: owner.cookie }, payload: { erasure: true } })).statusCode).toBe(201);
    expect(await erasure().run()).toBeGreaterThanOrEqual(1);

    const p = await db.project.findUniqueOrThrow({ where: { id: projectId } });
    expect(p).toMatchObject({ status: "CLOSED", closeReason: "ACCOUNT_DELETED" });
    const mine = (await app.inject({ method: "GET", url: "/api/v1/me/candidacies", headers: { cookie: ill.cookie } })).json().items;
    expect(mine.find((x: { projectId: string }) => x.projectId === projectId).status).toBe("CLOSED_BY_PROJECT");
    const u = await db.user.findUniqueOrThrow({ where: { id: owner.userId } });
    expect(u).toMatchObject({ status: "DELETED", displayName: "Deleted user" });
    expect(u.email).toMatch(/@deleted\.invalid$/);
    const view = (await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}`, headers: { cookie: ill.cookie } })).json();
    expect(view).toMatchObject({ otherParty: { name: "Deleted user" }, readOnly: true });
    expect((await app.inject({ method: "GET", url: `/api/v1/conversations/${c.id}/messages`, headers: { cookie: ill.cookie } })).json().items[0].body).toBe("Thanks for applying!");
    expect(await db.deletionLog.count({ where: { userIdHash: userIdHash(owner.userId) } })).toBe(1);
    expect(await erasure().run()).toBe(0);
  });

  it("erasing a selected illustrator counts as stepping back; the project reopens", async () => {
    const projectId = await project();
    const ill = await illustrator();
    const cand = (await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: ill.cookie }, payload: {} })).json();
    expect((await app.inject({ method: "POST", url: `/api/v1/candidacies/${cand.id}/selection`, headers: { origin, cookie: author.cookie } })).statusCode).toBe(200);
    await app.inject({ method: "POST", url: "/api/v1/me/deletion-request", headers: { origin, cookie: ill.cookie }, payload: { erasure: true } });
    await erasure().run();
    expect((await db.project.findUniqueOrThrow({ where: { id: projectId } })).status).toBe("OPEN");
    expect((await db.candidacy.findUniqueOrThrow({ where: { id: cand.id } })).status).toBe("SELECTION_CANCELLED");
  });
});
