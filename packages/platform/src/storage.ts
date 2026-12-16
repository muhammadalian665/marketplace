import {
  CopyObjectCommand, CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand,
  PutBucketCorsCommand, PutBucketPolicyCommand, PutBucketVersioningCommand, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Buckets (SAD 12, 16, 19). "restricted" is the locked bucket for suspected CSAM (SAD 16, D-38). */
export const BUCKETS = ["quarantine", "originals", "public-media", "attachments", "exports", "restricted"] as const;
export type BucketName = (typeof BUCKETS)[number];
/** Versioned private buckets (D-84). */
export const VERSIONED: readonly BucketName[] = ["originals", "attachments", "exports", "restricted"];

/** Signed URLs live 5 minutes (SAD 16, SDD 12.2). */
export const SIGNED_URL_TTL_S = 300;

export interface ObjectStorage {
  presignPut(bucket: BucketName, key: string, contentType: string, contentLength: number): Promise<string>;
  presignGet(bucket: BucketName, key: string, downloadName?: string): Promise<string>;
  get(bucket: BucketName, key: string): Promise<Buffer>;
  /** Size in bytes, or null if the object does not exist. */
  size(bucket: BucketName, key: string): Promise<number | null>;
  put(bucket: BucketName, key: string, body: Buffer, contentType: string, cacheControl?: string): Promise<void>;
  copy(from: BucketName, fromKey: string, to: BucketName, toKey: string): Promise<void>;
  delete(bucket: BucketName, key: string): Promise<void>;
  publicUrl(key: string): string;
}

export interface StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketPrefix: string;
  publicBaseUrl: string;
}

/** S3 API adapter for DigitalOcean Spaces (production) and SeaweedFS (local). */
export class S3ObjectStorage implements ObjectStorage {
  private readonly s3: S3Client;

  constructor(private readonly cfg: StorageConfig) {
    this.s3 = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      forcePathStyle: true,
      // Newer SDKs add a CRC32 of the (empty) body to presigned URLs, which breaks browser
      // uploads on S3-compatible stores; only send checksums when an operation requires one.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    });
  }

  bucket(name: BucketName): string {
    return `${this.cfg.bucketPrefix}${name}`;
  }

  presignPut(bucket: BucketName, key: string, contentType: string, contentLength: number): Promise<string> {
    // ContentLength is signed, so the upload must be exactly the declared size.
    return getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket(bucket), Key: key, ContentType: contentType, ContentLength: contentLength }), {
      expiresIn: SIGNED_URL_TTL_S,
      signableHeaders: new Set(["content-type", "content-length"]),
    });
  }

  presignGet(bucket: BucketName, key: string, downloadName?: string): Promise<string> {
    const disposition = downloadName ? `attachment; filename="${downloadName.replace(/[^\w.\- ]/g, "_")}"` : undefined;
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket(bucket), Key: key, ResponseContentDisposition: disposition }), {
      expiresIn: SIGNED_URL_TTL_S,
    });
  }

  async get(bucket: BucketName, key: string): Promise<Buffer> {
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket(bucket), Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }

  async size(bucket: BucketName, key: string): Promise<number | null> {
    try {
      return (await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket(bucket), Key: key }))).ContentLength ?? 0;
    } catch (e) {
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
      throw e;
    }
  }

  async put(bucket: BucketName, key: string, body: Buffer, contentType: string, cacheControl?: string): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket(bucket), Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }));
  }

  async copy(from: BucketName, fromKey: string, to: BucketName, toKey: string): Promise<void> {
    await this.s3.send(new CopyObjectCommand({ Bucket: this.bucket(to), Key: toKey, CopySource: `${this.bucket(from)}/${encodeURIComponent(fromKey)}` }));
  }

  async delete(bucket: BucketName, key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket(bucket), Key: key }));
  }

  publicUrl(key: string): string {
    return `${this.cfg.publicBaseUrl.replace(/\/$/, "")}/${key}`;
  }

  /**
   * Creates missing buckets, enables versioning on private ones and public read on
   * public-media only. Browsers upload straight to quarantine (SAD 16), so that bucket
   * allows PUT from the web app's origin only. Idempotent.
   */
  async ensureBuckets(webOrigins: readonly string[] = []): Promise<void> {
    for (const name of BUCKETS) {
      const Bucket = this.bucket(name);
      try {
        await this.s3.send(new HeadBucketCommand({ Bucket }));
      } catch {
        await this.s3.send(new CreateBucketCommand({ Bucket }));
      }
      if (VERSIONED.includes(name)) {
        await this.s3.send(new PutBucketVersioningCommand({ Bucket, VersioningConfiguration: { Status: "Enabled" } })).catch(() => undefined);
      }
    }
    const publicBucket = this.bucket("public-media");
    const policy = {
      Version: "2012-10-17",
      Statement: [{ Effect: "Allow", Principal: "*", Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${publicBucket}/*`] }],
    };
    await this.s3.send(new PutBucketPolicyCommand({ Bucket: publicBucket, Policy: JSON.stringify(policy) })).catch(() => undefined);
    if (webOrigins.length > 0) {
      await this.s3.send(new PutBucketCorsCommand({
        Bucket: this.bucket("quarantine"),
        CORSConfiguration: {
          CORSRules: [{ AllowedOrigins: webOrigins.map((o) => new URL(o).origin), AllowedMethods: ["PUT"], AllowedHeaders: ["content-type"], MaxAgeSeconds: 600 }],
        },
      }));
    }
  }
}

export function storageConfigFrom(c: {
  SPACES_ENDPOINT: string; SPACES_REGION: string; SPACES_KEY: string; SPACES_SECRET: string; SPACES_BUCKET_PREFIX: string; PUBLIC_MEDIA_BASE_URL: string;
}): StorageConfig {
  return {
    endpoint: c.SPACES_ENDPOINT, region: c.SPACES_REGION, accessKeyId: c.SPACES_KEY, secretAccessKey: c.SPACES_SECRET,
    bucketPrefix: c.SPACES_BUCKET_PREFIX, publicBaseUrl: c.PUBLIC_MEDIA_BASE_URL,
  };
}
