/** Shared NestJS injection tokens. Explicit tokens: nothing relies on emitted decorator metadata. */
export const PRISMA = Symbol.for("ibm.PRISMA");
export const CONFIG = Symbol.for("ibm.CONFIG");
export const CLOCK = Symbol.for("ibm.CLOCK");
export const RATE_LIMITER = Symbol.for("ibm.RATE_LIMITER");
