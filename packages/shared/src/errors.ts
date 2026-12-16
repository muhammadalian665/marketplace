/** Domain errors map to RFC 9457 problems at the HTTP edge (SAD section 21). */
export abstract class DomainError extends Error {
  abstract readonly type: string;
  abstract readonly status: 404 | 409 | 422;
}
export class IllegalTransitionError extends DomainError {
  readonly type = "illegal-transition";
  readonly status = 409 as const;
  constructor(entity: string, from: string, action: string) {
    super(`${entity} is ${from} and cannot ${action}.`);
  }
}
export class RuleViolationError extends DomainError {
  readonly type = "rule-violation";
  readonly status = 409 as const;
  constructor(readonly rule: string, message: string) {
    super(message);
  }
}
export class NotFoundError extends DomainError {
  readonly type = "not-found";
  readonly status = 404 as const;
  constructor(what: string) {
    super(`${what} not found`);
  }
}
export interface FieldError {
  field: string;
  message: string;
}
/** 422 with field details (SDD 5.1). */
export class ValidationError extends DomainError {
  readonly type = "validation";
  readonly status = 422 as const;
  constructor(readonly errors: FieldError[]) {
    super("Validation failed");
  }
}
