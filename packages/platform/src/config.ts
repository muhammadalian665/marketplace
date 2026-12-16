import { z } from "zod";

/** Environment configuration (SDD 12.3). The app refuses to start on missing or invalid values. */
const schema = z.object({
  APP_ENV: z.enum(["local", "test", "preview", "staging", "production"]),
  PUBLIC_WEB_URL: z.string().url(),
  API_URL: z.string().url(),
  DATABASE_URL: z.string().startsWith("postgresql://"),
  SPACES_ENDPOINT: z.string().url(),
  SPACES_KEY: z.string().min(1),
  SPACES_SECRET: z.string().min(1),
  SPACES_REGION: z.string().min(1).default("us-east-1"),
  SPACES_BUCKET_PREFIX: z.string().regex(/^[a-z0-9-]*$/).default(""),
  PUBLIC_MEDIA_BASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  POSTMARK_TOKEN: z.string().optional(),
  OXR_APP_ID: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    // Names only: never print secret values (NFR-PRIV-03).
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid configuration: ${problems}`);
  }
  if (result.data.APP_ENV === "production") {
    for (const key of ["POSTMARK_TOKEN", "OXR_APP_ID", "SENTRY_DSN"] as const)
      if (!result.data[key]) throw new Error(`Invalid configuration: ${key} is required in production`);
  }
  return result.data;
}
