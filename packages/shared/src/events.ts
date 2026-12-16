/** Domain event contract written to the transactional outbox (ADR-009). */
export interface DomainEvent<T extends string = string, P = Record<string, unknown>> {
  readonly id: string;
  readonly type: T;
  readonly occurredAt: Date;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payload: P;
}
