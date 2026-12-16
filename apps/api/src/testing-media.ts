import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import sharp from "sharp";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { NoWatermarks, PrismaMediaStore, ProcessImage, SharpImageProcessor } from "@ibm/modules/media";
import { systemClock } from "@ibm/shared";
import { testConfig, testDb } from "./testing.js";

/** Uploads a real image through the API and runs the worker's processing step (SAFE), for tests. */
export async function uploadApprovedImage(app: NestFastifyApplication, cookie: string, colour = "#7a5"): Promise<string> {
  const file = await sharp({ create: { width: 900, height: 700, channels: 3, background: colour } }).png().toBuffer();
  const origin = testConfig.PUBLIC_WEB_URL;
  const intent = (await app.inject({ method: "POST", url: "/api/v1/media/upload-intents", headers: { origin, cookie }, payload: { purpose: "PORTFOLIO", sizeBytes: file.length, contentType: "image/png" } })).json();
  await fetch(intent.uploadUrl, { method: "PUT", body: new Uint8Array(file), headers: { "content-type": "image/png" } });
  await app.inject({ method: "POST", url: `/api/v1/media/${intent.mediaId}/confirm`, headers: { origin, cookie } });
  const db = testDb();
  try {
    await new ProcessImage(new PrismaMediaStore(db), new S3ObjectStorage(storageConfigFrom(testConfig)), new SharpImageProcessor(),
      { screen: async () => ({ verdict: "SAFE", labels: [] }) }, new NoWatermarks(), systemClock).execute(intent.mediaId);
  } finally {
    await db.$disconnect();
  }
  return intent.mediaId as string;
}
