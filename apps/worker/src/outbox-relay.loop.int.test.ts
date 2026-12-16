import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7, type DomainEvent } from "@ibm/shared";
import { writeOutbox } from "@ibm/platform";
import { OutboxRelayLoop } from "./outbox-relay.loop.js";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("OutboxRelayLoop (integration)", () => {
  const db = createPrismaClient(url);
  afterAll(() => db.$disconnect());

  it("is woken by NOTIFY on commit, well before the poll interval", async () => {
    const aggregateId = uuidv7();
    const seen: DomainEvent[] = [];
    const loop = new OutboxRelayLoop(db, url!, [async (e) => { if (e.aggregateId === aggregateId) seen.push(e); }], 60_000);
    await loop.start();
    await new Promise((r) => setTimeout(r, 300));
    const t0 = Date.now();
    await db.$transaction((tx) => writeOutbox(tx, [{ type: "T", aggregateType: "looptest", aggregateId, payload: {} }]));
    while (seen.length === 0 && Date.now() - t0 < 5_000) await new Promise((r) => setTimeout(r, 25));
    await loop.stop();
    expect(seen).toHaveLength(1);
    expect(Date.now() - t0).toBeLessThan(2_000);
    await db.outboxEvent.deleteMany({ where: { aggregateId } });
  });
});
