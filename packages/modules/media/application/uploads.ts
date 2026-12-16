import { type Clock, NotFoundError, RuleViolationError, uuidv7 } from "@ibm/shared";
import { MediaAsset, PORTFOLIO_QUOTA, type MediaPurpose, type MediaStatus } from "../domain/media-asset.js";
import type { MediaStore, UploadStorage } from "./ports.js";

export const MediaEvents = {
  UploadConfirmed: "media.upload-confirmed",
} as const;

export interface Uploader {
  userId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
}

/** SAD section 16, stages 1 to 3: request a signed upload, upload directly, confirm. */
export class Uploads {
  constructor(private readonly store: MediaStore, private readonly storage: UploadStorage, private readonly clock: Clock) {}

  /** Stage 1: checks purpose, type, size and quota, then returns a 5-minute signed PUT URL. */
  async requestUpload(who: Uploader, purpose: MediaPurpose, bytes: number, contentType: string) {
    if (purpose === "PORTFOLIO" && who.role !== "ILLUSTRATOR")
      throw new RuleViolationError("D-34", "Only illustrators have a portfolio.");
    const now = this.clock.now();
    const id = uuidv7(now.getTime());
    const asset = MediaAsset.requested(id, who.userId, purpose, bytes, contentType);
    const quarantineKey = `${purpose.toLowerCase()}/${who.userId}/${id}`;
    await this.store.transaction(async (s) => {
      if (purpose === "PORTFOLIO" && (await s.countLive(who.userId, "PORTFOLIO")) >= PORTFOLIO_QUOTA)
        throw new RuleViolationError("D-34", `A portfolio holds at most ${PORTFOLIO_QUOTA} images.`);
      await s.insert({ ...asset.state, quarantineKey });
    });
    const uploadUrl = await this.storage.presignPut("quarantine", quarantineKey, contentType, bytes);
    return { mediaId: id, uploadUrl, method: "PUT" as const, headers: { "content-type": contentType }, expiresInSeconds: 300 };
  }

  /** Stage 3: the object must exist with exactly the declared size; processing is then queued through the outbox. */
  async confirm(ownerId: string, mediaId: string): Promise<{ status: MediaStatus }> {
    const now = this.clock.now();
    return this.store.transaction(async (s) => {
      const stored = await s.find(mediaId);
      if (!stored || stored.ownerId !== ownerId) throw new NotFoundError("Media");
      const size = await this.storage.size("quarantine", stored.quarantineKey);
      if (size === null) throw new RuleViolationError("upload-missing", "The file has not been uploaded yet.");
      if (size !== stored.declaredBytes) throw new RuleViolationError("upload-size", "The uploaded file does not match the declared size.");
      const asset = MediaAsset.restore(stored);
      const before = asset.state.version;
      asset.confirmUploaded();
      await s.save(asset.state, before);
      await s.emit([{ type: MediaEvents.UploadConfirmed, aggregateId: mediaId, payload: { mediaId, purpose: stored.purpose }, occurredAt: now }]);
      return { status: asset.state.status };
    });
  }

  /** GET /media/{id}: the owner polls processing status (SDD 7.3). */
  async status(ownerId: string, mediaId: string): Promise<{ id: string; purpose: MediaPurpose; status: MediaStatus }> {
    const stored = await this.store.transaction((s) => s.find(mediaId));
    if (!stored || stored.ownerId !== ownerId) throw new NotFoundError("Media");
    return { id: stored.id, purpose: stored.purpose, status: stored.status };
  }
}
