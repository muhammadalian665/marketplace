import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

run("selection: choose one illustrator, cancel, step back (UC-07, UC-08, FR-CAND-07, FR-CAND-10)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;
  let ref: { styleId: string; genreId: string; ageGroupId: string };
  let author: { cookie: string; userId: string };

  async function project(): Promise<string> {
    const p = (
      await app.inject({
        method: "POST", url: "/api/v1/projects", headers: { origin, cookie: author.cookie },
        payload: {
          title: "Moonlight Market", publicSummary: "A night market where everything sold is a dream.", brief: "Thirty-two pages of lanterns, stalls and sleepy shoppers.",
          ageGroupId: ref.ageGroupId, genreId: ref.genreId, styleIds: [ref.styleId], pageCount: 32,
          budgetMin: { amountMinor: 200_000, currency: "GBP" }, budgetMax: { amountMinor: 300_000, currency: "GBP" }, deadline: inDays(90), visibility: "PUBLIC",
        },
      })
    ).json();
    await app.inject({ method: "POST", url: `/api/v1/projects/${p.id}/publication`, headers: { origin, cookie: author.cookie } });
    return p.id;
  }

  async function applicant(projectId: string): Promise<{ cookie: string; userId: string; candidacyId: string }> {
    const u = await signedInUser(app, "ILLUSTRATOR");
    await db.user.update({ where: { id: u.userId }, data: { emailVerifiedAt: new Date() } });
    await db.illustratorProfile.upsert({ where: { userId: u.userId }, create: { userId: u.userId, reviewStatus: "APPROVED" }, update: { reviewStatus: "APPROVED" } });
    const c = await app.inject({ method: "POST", url: `/api/v1/projects/${projectId}/applications`, headers: { origin, cookie: u.cookie }, payload: {} });
    expect(c.statusCode).toBe(201);
    return { ...u, candidacyId: c.json().id };
  }

  const select = (cookie: string, id: string) => app.inject({ method: "POST", url: `/api/v1/candidacies/${id}/selection`, headers: { origin, cookie } });
  const cancel = (cookie: string, id: string) => app.inject({ method: "DELETE", url: `/api/v1/candidacies/${id}/selection`, headers: { origin, cookie } });
  const status = async (id: string) => (await db.candidacy.findUniqueOrThrow({ where: { id } })).status;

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

  it("selects one illustrator, closes the other active candidacies and matches the project in one go", async () => {
    const projectId = await project();
    const a = await applicant(projectId);
    const b = await applicant(projectId);
    const c = await applicant(projectId);
    await app.inject({ method: "POST", url: `/api/v1/candidacies/${c.candidacyId}/withdrawal`, headers: { origin, cookie: c.cookie } });

    expect((await select(a.cookie, a.candidacyId)).statusCode).toBe(404);
    expect((await select((await signedInUser(app, "AUTHOR")).cookie, a.candidacyId)).statusCode).toBe(404);

    const res = await select(author.cookie, a.candidacyId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ candidacyId: a.candidacyId, projectId, projectStatus: "MATCHED" });

    expect(await status(a.candidacyId)).toBe("SELECTED");
    const closed = await db.candidacy.findUniqueOrThrow({ where: { id: b.candidacyId } });
    expect(closed).toMatchObject({ status: "CLOSED_BY_SELECTION", closedFromStatus: "CONSIDERING" });
    expect(await status(c.candidacyId)).toBe("WITHDRAWN_BY_ILLUSTRATOR");
    expect((await db.project.findUniqueOrThrow({ where: { id: projectId } })).status).toBe("MATCHED");
    expect(await db.selection.count({ where: { projectId, cancelledAt: null } })).toBe(1);
    expect(await db.outboxEvent.count({ where: { aggregateId: a.candidacyId, type: "IllustratorSelected" } })).toBe(1);
    expect(await db.outboxEvent.count({ where: { aggregateId: b.candidacyId, type: "CandidacyClosedBySelection" } })).toBe(1);

    // A matched project has its illustrator: nobody else can be selected or apply.
    expect((await select(author.cookie, b.candidacyId)).statusCode).toBe(409);
  });

  it("lets exactly one of two simultaneous selections win (D-80)", async () => {
    const projectId = await project();
    const a = await applicant(projectId);
    const b = await applicant(projectId);
    const results = await Promise.all([select(author.cookie, a.candidacyId), select(author.cookie, b.candidacyId)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await db.candidacy.count({ where: { projectId, status: "SELECTED" } })).toBe(1);
    expect(await db.selection.count({ where: { projectId, cancelledAt: null } })).toBe(1);
  });

  it("cancelling reopens the project and the runner-ups; the selected illustrator may step back (D-29, D-72)", async () => {
    const projectId = await project();
    const a = await applicant(projectId);
    const b = await applicant(projectId);
    await select(author.cookie, a.candidacyId);

    expect((await cancel(author.cookie, b.candidacyId)).statusCode).toBe(409);
    expect((await cancel(b.cookie, a.candidacyId)).statusCode).toBe(404);

    const res = await cancel(author.cookie, a.candidacyId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ projectStatus: "OPEN", reopened: [b.candidacyId] });
    expect(await status(a.candidacyId)).toBe("SELECTION_CANCELLED");
    expect(await status(b.candidacyId)).toBe("CONSIDERING");
    expect((await db.project.findUniqueOrThrow({ where: { id: projectId } })).status).toBe("OPEN");
    expect(await db.selection.findFirst({ where: { candidacyId: a.candidacyId } })).toMatchObject({ cancelledBy: "AUTHOR" });

    // The runner-up can now be chosen, and can step back themselves.
    expect((await select(author.cookie, b.candidacyId)).statusCode).toBe(200);
    const stepBack = await cancel(b.cookie, b.candidacyId);
    expect(stepBack.json()).toMatchObject({ projectStatus: "OPEN" });
    expect(await db.selection.findFirst({ where: { candidacyId: b.candidacyId } })).toMatchObject({ cancelledBy: "ILLUSTRATOR" });
    expect(await status(b.candidacyId)).toBe("SELECTION_CANCELLED");
  });
});
