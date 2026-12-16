/** Environment for the e2e API, worker and storage setup (local services only). */
export const e2eEnv = {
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
