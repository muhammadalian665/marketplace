import pg from "pg";

/**
 * Every e2e request reaches the API from one local address, so the per-IP registration
 * and sign-in limits (SAD 15) would trip across runs. Clear those counters in the local
 * test database before the run; the limits themselves are covered by API tests.
 */
export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "postgresql://app:app@localhost:5432/marketplace";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("e2e global setup refuses to touch a non-local database");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(`DELETE FROM rate_limit_counters WHERE bucket LIKE 'register:%' OR bucket LIKE 'signin:%'`);
  await client.end();
}
