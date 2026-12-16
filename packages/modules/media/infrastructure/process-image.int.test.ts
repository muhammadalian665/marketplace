import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { createPrismaClient } from "@ibm/db";
import { S3ObjectStorage } from "@ibm/platform";
import { systemClock, uuidv7 } from "@ibm/shared";
import type { ScreeningVerdict } from "../domain/media-asset.js";
import { NoWatermarks, ProcessImage } from "../application/process-image.js";
import { Uploads } from "../application/uploads.js";
import { PrismaMediaStore } from "./prisma-media-store.js";
import { SharpImageProcessor } from "./sharp-image-processor.js";

const endpoint = process.env.SPACES_ENDPOINT;
const run = process.env.DATABASE_URL && endpoint ? describe : describe.skip;

run("ProcessImage (integration)", () => {
  const db = createPrismaClient();
  const storage = new S3ObjectStorage({
    endpoint: endpoint ?? "", region: "us-east-1", accessKeyId: "local-access-key", secretAccessKey: "local-secret-key",
    bucketPrefix: "ibm-local-", publicBaseUrl: `${endpoint}/ibm-local-public-media`,
  });
  const store = new PrismaMediaStore(db);
  const uploads = new Uploads(store, storage, systemClock);
  beforeAll(() => storage.ensureBuckets());
  afterAll(() => db.$disconnect());

  async function uploaded(file: Buffer, purpose: "PORTFOLIO" | "ATTACHMENT" = "PORTFOLIO"): Promise<string> {
    const intent = await uploads.requestUpload({ userId: uuidv7(), role: "ILLUSTRATOR" }, purpose, file.length, "image/jpeg");
    await fetch(intent.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/jpeg" } });
    const owner = (await db.mediaAsset.findUniqueOrThrow({ where: { id: intent.mediaId } })).ownerId;
    await uploads.confirm(owner, intent.mediaId);
    return intent.mediaId;
  }
  const processor = (verdict: ScreeningVerdict) =>
    new ProcessImage(store, storage, new SharpImageProcessor(), { screen: async () => ({ verdict, labels: [{ name: "Test", parent: null, confidence: 77 }] }) }, new NoWatermarks(), systemClock);
  const photo = () => sharp({ create: { width: 2400, height: 1800, channels: 3, background: "#c84" } }).jpeg().withExif({ IFD0: { Artist: "Hidden Name" } }).toBuffer();

  it("SAFE: publishes 1600 and 400 px variants publicly, keeps the original private, empties quarantine", async () => {
    const id = await uploaded(await photo());
    await processor("SAFE").execute(id);
    const m = await db.mediaAsset.findUniqueOrThrow({ where: { id }, include: { variants: true } });
    expect(m).toMatchObject({ status: "APPROVED", contentType: "image/jpeg", width: 2400, height: 1800 });
    expect(m.variants.map((v) => [v.kind, v.width]).sort()).toEqual([["PUBLIC_1600", 1600], ["THUMB_400", 400]]);
    const pub = await fetch(storage.publicUrl(m.variants[0]!.storageKey));
    expect(pub.status).toBe(200);
    expect(Buffer.from(await pub.arrayBuffer()).includes(Buffer.from("Hidden Name"))).toBe(false);
    expect(await storage.size("originals", m.originalKey!)).toBeGreaterThan(0);
    expect((await fetch(`${endpoint}/ibm-local-originals/${m.originalKey}`)).status).toBe(403);
    expect(await storage.size("quarantine", m.quarantineKey)).toBeNull();

    await processor("SAFE").execute(id); // retry is a no-op
    expect(await db.mediaVariant.count({ where: { mediaAssetId: id } })).toBe(2);
  });

  it("SAFE attachment: variants go to the private attachments bucket (D-37)", async () => {
    const id = await uploaded(await photo(), "ATTACHMENT");
    await processor("SAFE").execute(id);
    const v = await db.mediaVariant.findFirstOrThrow({ where: { mediaAssetId: id } });
    expect(await storage.size("attachments", v.storageKey)).toBeGreaterThan(0);
    expect((await fetch(storage.publicUrl(v.storageKey))).status).toBeGreaterThanOrEqual(400);
  });

  it("UNCERTAIN stays in quarantine for review; PROHIBITED is deleted; both keep labels", async () => {
    const unsure = await uploaded(await photo());
    await processor("UNCERTAIN").execute(unsure);
    const u = await db.mediaAsset.findUniqueOrThrow({ where: { id: unsure } });
    expect(u.status).toBe("NEEDS_REVIEW");
    expect(await storage.size("quarantine", u.quarantineKey)).not.toBeNull();
    expect(u.screeningLabels).toEqual([{ name: "Test", parent: null, confidence: 77 }]);

    const bad = await uploaded(await photo());
    await processor("PROHIBITED").execute(bad);
    const b = await db.mediaAsset.findUniqueOrThrow({ where: { id: bad } });
    expect(b.status).toBe("REJECTED");
    expect(await storage.size("quarantine", b.quarantineKey)).toBeNull();
  });

  it("SUSPECTED_CSAM goes to the locked bucket with no variants and raises media.restricted (D-38)", async () => {
    const id = await uploaded(await photo());
    await processor("SUSPECTED_CSAM").execute(id);
    const m = await db.mediaAsset.findUniqueOrThrow({ where: { id }, include: { variants: true } });
    expect(m.status).toBe("RESTRICTED");
    expect(m.variants).toHaveLength(0);
    expect(await storage.size("restricted", `${m.ownerId}/${id}`)).toBeGreaterThan(0);
    expect(await db.outboxEvent.count({ where: { aggregateId: id, type: "media.restricted" } })).toBe(1);
  });

  it("rejects a file that is not really an image", async () => {
    const id = await uploaded(Buffer.from("<html>definitely not a jpeg</html>"));
    await processor("SAFE").execute(id);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
  });
});
