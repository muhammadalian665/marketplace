import type { Tx } from "@ibm/db";
import { uuidv7, type DomainEvent } from "@ibm/shared";

export const OUTBOX_CHANNEL = "outbox_events";

export type NewEvent<T extends string = string, P = Record<string, unknown>> = Omit<DomainEvent<T, P>, "id" | "occurredAt"> & {
  occurredAt?: Date;
};

/**
 * Transactional outbox (ADR-009): events are inserted in the same transaction as
 * the change they describe, so nothing is published for a rolled-back change.
 * pg_notify is delivered only on commit and wakes the relay early.
 */
export async function writeOutbox(tx: Tx, events: readonly NewEvent[]): Promise<DomainEvent[]> {
  const written: DomainEvent[] = [];
  for (const e of events) {
    const occurredAt = e.occurredAt ?? new Date();
    const id = uuidv7(occurredAt.getTime());
    await tx.outboxEvent.create({
      data: {
        id,
        type: e.type,
        aggregateType: e.aggregateType,
        aggregateId: e.aggregateId,
        payload: e.payload as object,
        occurredAt,
      },
    });
    written.push({ ...e, id, occurredAt });
  }
  if (written.length > 0) await tx.$executeRaw`SELECT pg_notify(${OUTBOX_CHANNEL}, '')`;
  return written;
}
