import type PgBoss from "pg-boss";
import type { OutboxHandler } from "@ibm/platform";
import { MediaEvents, MediaProcessingEvents, type ProcessImage } from "@ibm/modules/media";
import type { RestrictedMediaHandler } from "@ibm/modules/moderation";
import { JOBS, RETRY } from "./jobs.js";

/** Outbox -> queue: a confirmed upload becomes one process-image job (singleton per media). */
export function mediaOutboxHandler(boss: PgBoss): OutboxHandler {
  return async (event) => {
    if (event.type !== MediaEvents.UploadConfirmed) return;
    const mediaId = String(event.payload.mediaId);
    await boss.send(JOBS.processImage, { mediaId }, { singletonKey: mediaId });
  };
}

/** D-38, FR-MOD-06: a restricted image suspends its uploader at once. */
export function restrictedMediaOutboxHandler(handler: RestrictedMediaHandler): OutboxHandler {
  return async (event) => {
    if (event.type !== MediaProcessingEvents.Restricted) return;
    await handler.handle(String(event.payload.ownerId), String(event.payload.mediaId));
  };
}

/** process-image worker (SDD 10.1): retries 5 times, then NEEDS_REVIEW. */
export async function registerMediaJobs(boss: PgBoss, processImage: ProcessImage, onError: (e: unknown) => void): Promise<void> {
  await boss.work<{ mediaId: string }>(JOBS.processImage, { includeMetadata: true, batchSize: 1 }, async ([job]) => {
    if (!job) return;
    try {
      await processImage.execute(job.data.mediaId);
    } catch (e) {
      onError(e);
      if (job.retryCount >= RETRY.retryLimit) {
        await processImage.giveUp(job.data.mediaId);
        return;
      }
      throw e;
    }
  });
}
