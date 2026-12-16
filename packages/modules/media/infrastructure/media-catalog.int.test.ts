import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { createPrismaClient } from "@ibm/db";
import { S3ObjectStorage } from "@ibm/platform";
import { NotFoundError, systemClock, uuidv7 } from "@ibm/shared";
import { MediaCatalog } from "../application/media-catalog.js";
import { NoWatermarks, ProcessImage } from "../application/process-image.js";
import { Uploads } from "../application/uploads.js";
import { PrismaMediaStore } from "./prisma-media-store.js";
import { SharpImageProcessor } from "./sharp-image-processor.js";

const endpoint = process.env.SPACES_ENDPOINT;
const run = process.env.DATABASE_URL && endpoint ? describe : describe.skip;

run("MediaCatalog (integration)", () => {
  const db = createPrismaClient();
  const storage = new S3ObjectStorage({
    endpoint: endpoint ?? "", region: "us-east-1", accessKeyId: "local-access-key", secretAccessKey: "local-secret-key",
    bucketPrefix: "ibm-local-", publicBaseUrl: `${endpoint}/ibm-local-public-media`,
  });
  const store = new PrismaMediaStore(db);
  const catalog = new MediaCatalog(store, storage);
  beforeAll(() => storage.ensureBuckets());
  afterAll(() => db.$disconnect());

  async function approved(ownerId: string): Promise<string> {
    const file = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#963" } }).png().toBuffer();
    const uploads = new Uploads(store, storage, systemClock);
    const i = await uploads.requestUpload({ userId: ownerId, role: "ILLUSTRATOR" }, "PORTFOLIO", file.length, "image/png");
    await fetch(i.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/png" } });
    await uploads.confirm(ownerId, i.mediaId);
    await new ProcessImage(store, storage, new SharpImageProcessor(), { screen: async () => ({ verdict: "SAFE", labels: [] }) }, new NoWatermarks(), systemClock).execute(i.mediaId);
    return i.mediaId;
  }

  it("describes approved images with public URLs and deletes them from public delivery", async () => {
    const owner = uuidv7();
    const id = await approved(owner);
    const s = (await catalog.describe([id])).get(id)!;
    expect(s.status).toBe("APPROVED");
    expect((await fetch(s.urls!.thumb)).status).toBe(200);

    await expect(catalog.deleteOwned(uuidv7(), id)).rejects.toThrow(NotFoundError);
    await catalog.deleteOwned(owner, id);
    expect((await catalog.describe([id])).get(id)).toMatchObject({ status: "DELETED", urls: null });
    expect((await fetch(s.urls!.thumb)).status).toBeGreaterThanOrEqual(400);
    await catalog.deleteOwned(owner, id); // idempotent
  });
});
