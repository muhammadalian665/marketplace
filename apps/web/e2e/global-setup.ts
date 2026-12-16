import { execSync } from "node:child_process";
import { e2eEnv } from "./env";
import { clearAuthRateLimits } from "./limits";

/** Clears auth rate-limit counters and prepares storage before the run. */
export default async function globalSetup(): Promise<void> {
  await clearAuthRateLimits();

  // Browsers upload straight to storage; allow both the dev (3000) and e2e (3100) origins.
  execSync("pnpm --filter @ibm/worker setup:storage", {
    stdio: "inherit",
    env: { ...process.env, ...e2eEnv, STORAGE_CORS_ORIGINS: "http://localhost:3000,http://localhost:3100" },
  });
}
