import pg from "pg";

/**
 * Every e2e request reaches the API from one local address, so the per-IP registration
 * and sign-in limits (SAD 15: 5 registrations per IP per hour) trip once the suite
 * registers more than a handful of accounts. Clear those counters in the local test
 * database; the limits themselves are covered by API tests.
 */
export async function clearAuthRateLimits(): Promise<void> {
  await withLocalDb((c) => c.query(`DELETE FROM rate_limit_counters WHERE bucket LIKE 'register:%' OR bucket LIKE 'signin:%'`));
}

/** Stands in for clicking the emailed link, which the e2e run cannot receive. */
export async function markEmailVerified(email: string): Promise<void> {
  await withLocalDb((c) => c.query(`UPDATE users SET email_verified_at = now() WHERE email = $1`, [email]));
}

/** Stands in for an administrator approving the illustrator (the review screen comes later). */
export async function markIllustratorApproved(email: string): Promise<void> {
  await withLocalDb((c) =>
    c.query(
      `INSERT INTO illustrator_profiles (user_id, review_status, updated_at)
       SELECT id, 'APPROVED', now() FROM users WHERE email = $1
       ON CONFLICT (user_id) DO UPDATE SET review_status = 'APPROVED', updated_at = now()`,
      [email],
    ),
  );
}

async function withLocalDb(fn: (c: pg.Client) => Promise<unknown>): Promise<void> {
  const url = process.env.DATABASE_URL ?? "postgresql://app:app@localhost:5432/marketplace";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("e2e refuses to touch a non-local database");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await fn(client);
  } finally {
    await client.end();
  }
}

/** Promotes a signed-in account to administrator and marks its sessions as past MFA (TOTP cannot be typed in a test). */
export async function makeAdministrator(email: string): Promise<void> {
  await withLocalDb(async (c) => {
    await c.query(`UPDATE users SET role = 'ADMINISTRATOR' WHERE email = $1`, [email]);
    await c.query(`UPDATE sessions SET mfa_verified = true WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [email]);
  });
}

/** Puts an illustrator in the review queue. */
export async function markPendingReview(email: string): Promise<void> {
  await withLocalDb((c) =>
    c.query(
      `INSERT INTO illustrator_profiles (user_id, review_status, updated_at)
       SELECT id, 'PENDING_REVIEW', now() FROM users WHERE email = $1
       ON CONFLICT (user_id) DO UPDATE SET review_status = 'PENDING_REVIEW', updated_at = now()`,
      [email],
    ),
  );
}
