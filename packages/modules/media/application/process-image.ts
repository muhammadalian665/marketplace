import { randomBytes } from "node:crypto";
import { NotFoundError, type Clock } from "@ibm/shared";
import type { BucketName, ObjectStorage } from "@ibm/platform";
import { MediaAsset } from "../domain/media-asset.js";
import type { ImageModerationPort, ImageProcessor, MediaEvent, MediaStore, ProcessingRecord, WatermarkLookup } from "./ports.js";

export const MediaProcessingEvents = {
  Processed: "media.processed",
  Restricted: "media.restricted",
} as const;

/** Variants are cached for a year; keys are unguessable and never reused (SAD 16, SAD 20). */
const IMMUTABLE = "public, max-age=31536000, immutable";

/**
 * process-image job (SDD 10.1, SAD 16 stages 4-7). Idempotent: only PENDING_SCAN assets
 * are processed, so a retried or duplicate job changes nothing.
 */
export class ProcessImage {
  constructor(
    private readonly store: MediaStore,
    private readonly storage: ObjectStorage,
    private readonly images: ImageProcessor,
    private readonly moderation: ImageModerationPort,
    private readonly watermarks: WatermarkLookup,
    private readonly clock: Clock,
  ) {}

  async execute(mediaId: string): Promise<void> {
    const stored = await this.store.transaction((s) => s.find(mediaId));
    if (!stored || stored.status !== "PENDING_SCAN") return;

    const file = await this.storage.get("quarantine", stored.quarantineKey);
    const asset = MediaAsset.restore(stored);
    const version = asset.state.version;

    // Stage 4: verify by content.
    if (!asset.verified(await this.images.inspect(file))) {
      await this.finish(asset, version, { originalKey: null, screeningLabels: null, screenedAt: null, variants: [] });
      await this.storage.delete("quarantine", stored.quarantineKey);
      return;
    }

    // Stage 5: re-encode; the screened image is the re-encoded one (SAD 16).
    const watermarkText = stored.purpose === "PORTFOLIO" ? await this.watermarks.watermarkTextFor(stored.ownerId) : null;
    const variants = await this.images.variants(file, watermarkText ? { watermarkText } : {});

    // Stage 6: screen.
    const result = await this.moderation.screen(variants[0]!.body);
    asset.screened(result.verdict);
    const now = this.clock.now();
    const base = { screeningLabels: result.labels, screenedAt: now };

    switch (asset.state.status) {
      case "APPROVED":
        await this.publish(stored, asset, version, variants, base);
        return;
      case "NEEDS_REVIEW":
        // Stays in quarantine until an administrator decides (FR-MOD-02).
        await this.finish(asset, version, { ...base, originalKey: null, variants: [] });
        return;
      case "RESTRICTED": {
        // D-38: locked bucket, no thumbnails, Moderation suspends the account.
        const key = `${stored.ownerId}/${stored.id}`;
        await this.storage.copy("quarantine", stored.quarantineKey, "restricted", key);
        await this.finish(asset, version, { ...base, originalKey: null, variants: [] }, [
          { type: MediaProcessingEvents.Restricted, aggregateId: stored.id, payload: { mediaId: stored.id, ownerId: stored.ownerId }, occurredAt: now },
        ]);
        await this.storage.delete("quarantine", stored.quarantineKey);
        return;
      }
      default:
        // REJECTED: delete the file, keep the record and labels for appeals.
        await this.finish(asset, version, { ...base, originalKey: null, variants: [] });
        await this.storage.delete("quarantine", stored.quarantineKey);
    }
  }

  /** Stage 7: publish. Attachments are never public (D-37). */
  private async publish(
    stored: { id: string; ownerId: string; purpose: string; quarantineKey: string },
    asset: MediaAsset,
    version: number,
    variants: Awaited<ReturnType<ImageProcessor["variants"]>>,
    base: { screeningLabels: unknown; screenedAt: Date | null },
  ): Promise<void> {
    const target: BucketName = stored.purpose === "ATTACHMENT" ? "attachments" : "public-media";
    const prefix = `${stored.purpose.toLowerCase()}/${stored.id}/${randomBytes(12).toString("hex")}`;
    const written = [];
    for (const v of variants) {
      const key = `${prefix}/${v.kind.toLowerCase()}.webp`;
      await this.storage.put(target, key, v.body, v.contentType, target === "public-media" ? IMMUTABLE : undefined);
      written.push({ kind: v.kind, storageKey: key, width: v.width, height: v.height, bytes: v.body.length });
    }
    const originalKey = `${stored.purpose.toLowerCase()}/${stored.ownerId}/${stored.id}`;
    await this.storage.copy("quarantine", stored.quarantineKey, "originals", originalKey);
    await this.finish(asset, version, { ...base, originalKey, variants: written } as ProcessingRecord);
    await this.storage.delete("quarantine", stored.quarantineKey);
  }

  /**
   * Administrator decision on an uncertain image (FR-MOD-02): approval publishes it exactly as a
   * safe result would; rejection deletes the quarantined file and keeps the record.
   */
  async review(mediaId: string, approve: boolean): Promise<"APPROVED" | "REJECTED"> {
    const stored = await this.store.transaction((s) => s.find(mediaId));
    const asset = stored ? MediaAsset.restore(stored) : null;
    if (!stored || !asset) throw new NotFoundError("Image");
    const version = asset.state.version;
    asset.reviewed(approve);
    // Null labels keep the stored screening labels.
    const base = { screeningLabels: null, screenedAt: this.clock.now() };
    if (approve) {
      const file = await this.storage.get("quarantine", stored.quarantineKey);
      const watermarkText = stored.purpose === "PORTFOLIO" ? await this.watermarks.watermarkTextFor(stored.ownerId) : null;
      await this.publish(stored, asset, version, await this.images.variants(file, watermarkText ? { watermarkText } : {}), base);
      return "APPROVED";
    }
    await this.finish(asset, version, { ...base, originalKey: null, variants: [] } as ProcessingRecord);
    await this.storage.delete("quarantine", stored.quarantineKey);
    return "REJECTED";
  }

  /**
   * After the last retry fails (SDD 10.1: "5; then NEEDS_REVIEW"): never publish an
   * unscreened image; hand it to an administrator instead.
   */
  async giveUp(mediaId: string): Promise<void> {
    const stored = await this.store.transaction((s) => s.find(mediaId));
    if (!stored || stored.status !== "PENDING_SCAN") return;
    const asset = MediaAsset.restore(stored);
    const version = asset.state.version;
    asset.screened("UNCERTAIN");
    await this.finish(asset, version, { originalKey: null, screeningLabels: null, screenedAt: null, variants: [] });
  }

  private async finish(asset: MediaAsset, expectedVersion: number, record: ProcessingRecord, extra: MediaEvent[] = []): Promise<void> {
    const s = asset.state;
    await this.store.transaction(async (tx) => {
      await tx.save(s, expectedVersion);
      await tx.saveProcessing(s.id, record);
      await tx.emit([
        { type: MediaProcessingEvents.Processed, aggregateId: s.id, payload: { mediaId: s.id, ownerId: s.ownerId, purpose: s.purpose, status: s.status }, occurredAt: this.clock.now() },
        ...extra,
      ]);
    });
  }
}

/** Until Profiles answers the watermark opt-in, no watermark is applied (D-35 default). */
export class NoWatermarks implements WatermarkLookup {
  async watermarkTextFor(): Promise<string | null> {
    return null;
  }
}
