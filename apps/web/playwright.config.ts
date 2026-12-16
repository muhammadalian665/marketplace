import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end journeys (SAD 23) against a real API and the production web build.
 * Needs PostgreSQL and storage from infra/docker-compose.yml, with migrations applied.
 */
const env = {
  APP_ENV: "test",
  PUBLIC_WEB_URL: "http://localhost:3100",
  API_URL: "http://localhost:4100",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://app:app@localhost:5432/marketplace",
  SPACES_ENDPOINT: "http://localhost:8333",
  SPACES_KEY: "local-access-key",
  SPACES_SECRET: "local-secret-key",
  SPACES_BUCKET_PREFIX: "ibm-local-",
  PUBLIC_MEDIA_BASE_URL: "http://localhost:8333/ibm-local-public-media",
  SESSION_SECRET: "e2e-session-secret-of-at-least-32-chars",
  MODERATION_PROVIDER: "local",
};

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  fullyParallel: false,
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
      // API_URL is read at request time by the proxy route, so this build works on any port.
      command: "pnpm exec next start -p 3100",
      url: "http://localhost:3100",
      env: { API_URL: "http://localhost:4100" },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
