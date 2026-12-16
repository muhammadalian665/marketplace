import type { PrismaClient } from "@ibm/db";
import { RateLimitedError } from "@ibm/shared";

/** Initial limits from SAD section 15 (configurable). */
export const RATE_LIMITS = {
  signInAccount: { limit: 10, windowSeconds: 15 * 60 },
  signInIp: { limit: 50, windowSeconds: 15 * 60 },
  registrationIp: { limit: 5, windowSeconds: 60 * 60 },
  application: { limit: 30, windowSeconds: 24 * 60 * 60 },
  invitationAuthor: { limit: 50, windowSeconds: 24 * 60 * 60 },
  invitationProject: { limit: 10, windowSeconds: 60 * 60 },
  message: { limit: 60, windowSeconds: 60 },
  projectCreation: { limit: 10, windowSeconds: 24 * 60 * 60 },
  report: { limit: 20, windowSeconds: 24 * 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the window resets, for Retry-After and RateLimit headers. */
  resetSeconds: number;
}

export function windowStart(now: Date, windowSeconds: number): Date {
  const ms = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

/**
 * Fixed-window counter in an unlogged PostgreSQL table, one upsert per hit (ADR-010),
 * so limits hold across API instances without an extra cache.
 */
export async function hitRateLimit(db: PrismaClient, bucket: string, rule: RateLimitRule, now: Date = new Date()): Promise<RateLimitResult> {
  const start = windowStart(now, rule.windowSeconds);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_counters (bucket, window_start, count)
    VALUES (${bucket}, ${start}, 1)
    ON CONFLICT (bucket, window_start) DO UPDATE SET count = rate_limit_counters.count + 1
    RETURNING count`;
  const count = Number(rows[0]?.count ?? 1);
  const resetSeconds = Math.max(1, Math.ceil((start.getTime() + rule.windowSeconds * 1000 - now.getTime()) / 1000));
  return { allowed: count <= rule.limit, limit: rule.limit, remaining: Math.max(0, rule.limit - count), resetSeconds };
}

/** Deletes expired windows; run by a nightly job. */
export async function purgeRateLimitCounters(db: PrismaClient, olderThan: Date): Promise<number> {
  return db.$executeRaw`DELETE FROM rate_limit_counters WHERE window_start < ${olderThan}`;
}

/** Counts a hit and throws RateLimitedError (429 + Retry-After) when over the limit. */
export async function enforceRateLimit(db: PrismaClient, bucket: string, rule: RateLimitRule, now: Date = new Date()): Promise<RateLimitResult> {
  const r = await hitRateLimit(db, bucket, rule, now);
  if (!r.allowed) throw new RateLimitedError(r.resetSeconds);
  return r;
}

/** Injectable limiter, so HTTP and application code never touch the database client. */
export class RateLimiter {
  constructor(private readonly db: PrismaClient) {}
  enforce(bucket: string, rule: RateLimitRule, now: Date = new Date()): Promise<RateLimitResult> {
    return enforceRateLimit(this.db, bucket, rule, now);
  }
}
