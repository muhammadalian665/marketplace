/**
 * Creates the object-storage buckets, versioning, the public-read policy and the
 * quarantine CORS rule (SAD 16, D-84). Idempotent; run on deploy.
 * STORAGE_CORS_ORIGINS (comma-separated) overrides the web origins allowed to upload;
 * it defaults to PUBLIC_WEB_URL.
 */
import { loadConfig, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";

const config = loadConfig();
const origins = (process.env.STORAGE_CORS_ORIGINS ?? config.PUBLIC_WEB_URL).split(",").map((o) => o.trim()).filter(Boolean);
await new S3ObjectStorage(storageConfigFrom(config)).ensureBuckets(origins);
console.log(`Storage buckets ready; uploads allowed from ${origins.join(", ")}`);
