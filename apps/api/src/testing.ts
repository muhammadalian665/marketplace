import { createPrismaClient } from "@ibm/db";
import type { AppConfig } from "@ibm/platform";

export const testConfig: AppConfig = {
  APP_ENV: "test",
  PUBLIC_WEB_URL: "http://localhost:3000",
  API_URL: "http://localhost:4000",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://app:app@localhost:5432/marketplace",
  SPACES_ENDPOINT: process.env.SPACES_ENDPOINT ?? "http://localhost:8333",
  SPACES_REGION: "us-east-1",
  SPACES_KEY: process.env.SPACES_KEY ?? "local-access-key",
  SPACES_SECRET: process.env.SPACES_SECRET ?? "local-secret-key",
  SPACES_BUCKET_PREFIX: "ibm-local-",
  PUBLIC_MEDIA_BASE_URL: "http://localhost:8333/ibm-local-public-media",
  SESSION_SECRET: "x".repeat(32),
};

export const testDb = () => createPrismaClient(testConfig.DATABASE_URL);
