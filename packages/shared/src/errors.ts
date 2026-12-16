/** Domain errors map to RFC 9457 problems at the HTTP edge (SAD section 21). */
export abstract class DomainError extends Error {
  abstract readonly type: string;
  abstract readonly status: 401 | 403 | 404 | 409 | 412 | 422 | 429;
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

/** 429 with Retry-After (SDD 5.1); limits from SAD section 15. */
export class RateLimitedError extends DomainError {
  readonly type = "rate-limited";
  readonly status = 429 as const;
  constructor(readonly retryAfterSeconds: number) {
    super("Too many requests. Try again later.");
  }
}

/** 412: the If-Match version is stale (SDD 5.1). */
export class StaleVersionError extends DomainError {
  readonly type = "precondition-failed";
  readonly status = 412 as const;
  constructor() {
    super("The resource has changed. Reload and try again.");
  }
}

/** The caller is known but may not do this yet, such as publishing before verifying the email (SAD 165). */
export class ForbiddenError extends DomainError {
  readonly type = "forbidden";
  readonly status = 403 as const;
  constructor(message: string) {
    super(message);
  }
}
