/** Creates the object-storage buckets, versioning and public-read policy (SAD 16, D-84). Idempotent; run on deploy. */
import { loadConfig, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";

await new S3ObjectStorage(storageConfigFrom(loadConfig())).ensureBuckets();
console.log("Storage buckets ready");
