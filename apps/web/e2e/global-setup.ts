import { execSync } from "node:child_process";
import pg from "pg";
import { e2eEnv } from "./env";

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

  // Browsers upload straight to storage; allow both the dev (3000) and e2e (3100) origins.
  execSync("pnpm --filter @ibm/worker setup:storage", {
    stdio: "inherit",
    env: { ...process.env, ...e2eEnv, STORAGE_CORS_ORIGINS: "http://localhost:3000,http://localhost:3100" },
  });
}
