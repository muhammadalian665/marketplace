/** Creates the object-storage buckets, versioning and public-read policy (SAD 16, D-84). Idempotent; run on deploy. */
import { loadConfig, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";

const config = loadConfig();
await new S3ObjectStorage(storageConfigFrom(config)).ensureBuckets([config.PUBLIC_WEB_URL]);
console.log("Storage buckets ready");
