import { createHash } from "node:crypto";
import type { PrismaClient } from "@ibm/db";

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export type IdempotencyStart =
  | { kind: "new" }
  /** Same key, same request, finished: return the stored response. */
  | { kind: "replay"; statusCode: number; body: unknown }
  /** Same key still being processed by another request. */
  | { kind: "in_progress" }
  /** Same key reused with a different request body. */
  | { kind: "mismatch" };

export function hashRequest(method: string, path: string, body: unknown): string {
  return createHash("sha256").update(`${method} ${path}\n${JSON.stringify(body ?? null)}`).digest("hex");
}

/**
 * Idempotency-Key handling (SAD section 21, SDD 5.1). The first request claims the key
 * with an insert; retries get the stored result for 24 hours.
 */
export async function beginIdempotent(db: PrismaClient, userId: string, key: string, requestHash: string, now = new Date()): Promise<IdempotencyStart> {
  const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);
  const claimed = await db.$executeRaw`
    INSERT INTO idempotency_keys (user_id, key, request_hash, expires_at, created_at, updated_at)
    VALUES (${userId}::uuid, ${key}, ${requestHash}, ${expiresAt}, ${now}, ${now})
    ON CONFLICT (user_id, key) DO UPDATE
      SET request_hash = EXCLUDED.request_hash, status_code = NULL, response_body = NULL,
          expires_at = EXCLUDED.expires_at, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at
      WHERE idempotency_keys.expires_at <= ${now}`;
  if (claimed === 1) return { kind: "new" };

  const row = await db.idempotencyKey.findUniqueOrThrow({ where: { userId_key: { userId, key } } });
  if (row.requestHash !== requestHash) return { kind: "mismatch" };
  if (row.statusCode === null) return { kind: "in_progress" };
  return { kind: "replay", statusCode: row.statusCode, body: row.responseBody };
}

export async function completeIdempotent(db: PrismaClient, userId: string, key: string, statusCode: number, body: unknown): Promise<void> {
  await db.idempotencyKey.update({
    where: { userId_key: { userId, key } },
    data: { statusCode, responseBody: (body ?? null) as object },
  });
}

/** Releases a claim after a failure that should not be replayed (for example a 5xx). */
export async function abandonIdempotent(db: PrismaClient, userId: string, key: string): Promise<void> {
  await db.idempotencyKey.deleteMany({ where: { userId, key, statusCode: null } });
}

export async function purgeIdempotencyKeys(db: PrismaClient, now = new Date()): Promise<number> {
  return (await db.idempotencyKey.deleteMany({ where: { expiresAt: { lte: now } } })).count;
}
