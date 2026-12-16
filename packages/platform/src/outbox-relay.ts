import type { PrismaClient } from "@ibm/db";
import type { DomainEvent } from "@ibm/shared";

export type OutboxHandler = (event: DomainEvent) => Promise<void>;

interface Row {
  id: string;
  type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
}

/**
 * Publishes committed outbox events to handlers in occurrence order and marks them
 * published (SDD 10.1, outbox-relay). Rows are claimed with SKIP LOCKED so a second
 * relay never handles the same event concurrently. Handlers must be idempotent: an
 * event is retried if any handler throws, and the batch stops there to keep order.
 * Returns the number of events published.
 */
export async function relayOutboxBatch(db: PrismaClient, handlers: readonly OutboxHandler[], batchSize = 100): Promise<number> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Row[]>`
      SELECT id, type, aggregate_type, aggregate_id, payload, occurred_at
      FROM outbox_events
      WHERE published_at IS NULL
      ORDER BY occurred_at, id
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED`;
    let published = 0;
    for (const r of rows) {
      const event: DomainEvent = {
        id: r.id, type: r.type, aggregateType: r.aggregate_type, aggregateId: r.aggregate_id,
        payload: r.payload, occurredAt: r.occurred_at,
      };
      try {
        for (const h of handlers) await h(event);
      } catch {
        await tx.outboxEvent.update({ where: { id: r.id }, data: { attempts: { increment: 1 } } });
        break;
      }
      await tx.outboxEvent.update({ where: { id: r.id }, data: { publishedAt: new Date() } });
      published++;
    }
    return published;
  }, { timeout: 30_000 });
}
