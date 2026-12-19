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
  /** Reverse-proxy hops in front of the API (the platform load balancer). Only these are trusted for the client IP. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  MODERATION_PROVIDER: z.enum(["rekognition", "local"]).default("local"),
  AWS_REKOGNITION_REGION: z.string().default("eu-west-2"),
  AWS_REKOGNITION_ACCESS_KEY_ID: z.string().optional(),
  AWS_REKOGNITION_SECRET_ACCESS_KEY: z.string().optional(),
  MODERATION_REJECT_CONFIDENCE: z.coerce.number().min(0).max(100).default(90),
  MODERATION_REVIEW_CONFIDENCE: z.coerce.number().min(0).max(100).default(50),
  POSTMARK_TOKEN: z.string().optional(),
  EMAIL_FROM: z.string().default("Illustrated Book Marketplace <hello@example.com>"),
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
  const c = result.data;
  if (c.MODERATION_REVIEW_CONFIDENCE > c.MODERATION_REJECT_CONFIDENCE)
    throw new Error("Invalid configuration: MODERATION_REVIEW_CONFIDENCE must not exceed MODERATION_REJECT_CONFIDENCE");
  // Never publish unscreened images outside local development (D-36).
  if (c.APP_ENV !== "local" && c.APP_ENV !== "test" && c.MODERATION_PROVIDER !== "rekognition")
    throw new Error("Invalid configuration: MODERATION_PROVIDER must be rekognition outside local and test");
  if (c.MODERATION_PROVIDER === "rekognition" && (!c.AWS_REKOGNITION_ACCESS_KEY_ID || !c.AWS_REKOGNITION_SECRET_ACCESS_KEY))
    throw new Error("Invalid configuration: AWS_REKOGNITION_ACCESS_KEY_ID and AWS_REKOGNITION_SECRET_ACCESS_KEY are required");
  return c;
}
