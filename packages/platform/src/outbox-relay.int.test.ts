import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7, type DomainEvent } from "@ibm/shared";
import { writeOutbox } from "./outbox.js";
import { relayOutboxBatch } from "./outbox-relay.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("relayOutboxBatch (integration)", () => {
  const db = createPrismaClient();
  afterAll(() => db.$disconnect());
  beforeEach(() => db.outboxEvent.deleteMany({ where: { aggregateType: "relaytest" } }));

  const add = (aggregateId: string, n: number) =>
    db.$transaction((tx) => writeOutbox(tx, [{ type: "T", aggregateType: "relaytest", aggregateId, payload: { n }, occurredAt: new Date(Date.UTC(2026, 0, 1, 0, 0, n)) }]));

  it("delivers in order and marks published; a second run delivers nothing", async () => {
    const id = uuidv7();
    await add(id, 1);
    await add(id, 2);
    const seen: DomainEvent[] = [];
    await relayOutboxBatch(db, [async (e) => { if (e.aggregateId === id) seen.push(e); }]);
    expect(seen.map((e) => e.payload.n)).toEqual([1, 2]);
    seen.length = 0;
    await relayOutboxBatch(db, [async (e) => { if (e.aggregateId === id) seen.push(e); }]);
    expect(seen).toHaveLength(0);
  });

  it("keeps a failed event unpublished and stops the batch to preserve order", async () => {
    const id = uuidv7();
    await add(id, 1);
    await add(id, 2);
    await relayOutboxBatch(db, [async (e) => { if (e.aggregateId === id && e.payload.n === 1) throw new Error("smtp down"); }]);
    const rows = await db.outboxEvent.findMany({ where: { aggregateId: id }, orderBy: { occurredAt: "asc" } });
    expect(rows.map((r) => [r.publishedAt === null, r.attempts])).toEqual([[true, 1], [true, 0]]);
  });
});
