import { defineConfig, devices } from "@playwright/test";
import { e2eEnv } from "./e2e/env";

/**
 * End-to-end journeys (SAD 23) against a real API and the production web build.
 * Needs PostgreSQL and storage from infra/docker-compose.yml, with migrations applied.
 */
const env = e2eEnv;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  // Registration and sign-in hash passwords with argon2 (deliberately slow, SAD 14) while
  // several journeys run at once; 5 s for an assertion is too tight for that.
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // Each journey drives a browser against one local API that hashes passwords (argon2) and
  // processes images; with more workers they starved each other and timed out.
  workers: 2,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @ibm/api start",
      url: "http://localhost:4100/healthz",
      env: { ...env, PORT: "4100" },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      // Processes uploaded images (SDD 10.1); it has no HTTP port, so wait for its start-up log.
      command: "pnpm --filter @ibm/worker start",
      env,
      wait: { stdout: /WorkerModule dependencies initialized/ },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      // API_URL is read at request time by the proxy route, so this build works on any port.
      command: "pnpm exec next start -p 3100",
      url: "http://localhost:3100",
      env: { API_URL: "http://localhost:4100" },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
