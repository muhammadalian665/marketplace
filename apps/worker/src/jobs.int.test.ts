import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type PgBoss from "pg-boss";
import { createBoss, ensureSchedules, JOBS } from "./jobs.js";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("pg-boss as the app role (integration)", () => {
  let boss: PgBoss;
  beforeAll(async () => {
    boss = createBoss(url!, { worker: true });
    await boss.start();
  });
  afterAll(() => boss.stop({ graceful: false, wait: true }));

  it("ensures queues and schedules, then runs a job", async () => {
    await ensureSchedules(boss);
    const done = new Promise<unknown>((resolve) => {
      void boss.work(JOBS.sessionCleanup, { pollingIntervalSeconds: 0.5 }, async ([job]) => resolve(job!.data));
    });
    await boss.send(JOBS.sessionCleanup, { probe: 1 });
    expect(await done).toEqual({ probe: 1 });
  });
});
