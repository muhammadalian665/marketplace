import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import { writeOutbox } from "./outbox.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("writeOutbox (integration)", () => {
  const db = createPrismaClient();
  afterAll(() => db.$disconnect());

  it("persists events with the transaction", async () => {
    const aggregateId = uuidv7();
    await db.$transaction((tx) => writeOutbox(tx, [{ type: "TestHappened", aggregateType: "test", aggregateId, payload: { n: 1 } }]));
    const rows = await db.outboxEvent.findMany({ where: { aggregateId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.publishedAt).toBeNull();
    await db.outboxEvent.deleteMany({ where: { aggregateId } });
  });

  it("writes nothing when the transaction rolls back", async () => {
    const aggregateId = uuidv7();
    await expect(
      db.$transaction(async (tx) => {
        await writeOutbox(tx, [{ type: "TestHappened", aggregateType: "test", aggregateId, payload: {} }]);
        throw new Error("business rule failed");
      }),
    ).rejects.toThrow("business rule failed");
    expect(await db.outboxEvent.count({ where: { aggregateId } })).toBe(0);
  });
});
