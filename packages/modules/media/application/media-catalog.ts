import { NotFoundError } from "@ibm/shared";
import { MediaAsset, type MediaPurpose, type MediaStatus } from "../domain/media-asset.js";

export interface MediaSummary {
  id: string;
  ownerId: string;
  purpose: MediaPurpose;
  status: MediaStatus;
  /** Public URLs exist only for APPROVED portfolio and avatar images (BRULE-13). */
  urls: { large: string; thumb: string; watermarked: string | null } | null;
  width: number | null;
  height: number | null;
}

export interface CatalogRow {
  id: string;
  ownerId: string;
  purpose: MediaPurpose;
  status: MediaStatus;
  declaredBytes: number;
  width: number | null;
  height: number | null;
  version: number;
  variants: { kind: string; storageKey: string }[];
  originalKey: string | null;
  quarantineKey: string;
}

export interface CatalogStore {
  findMany(ids: readonly string[]): Promise<CatalogRow[]>;
  markDeleted(id: string, expectedVersion: number): Promise<boolean>;
}

export interface CatalogStorage {
  delete(bucket: "public-media" | "attachments" | "originals" | "quarantine", key: string): Promise<void>;
  publicUrl(key: string): string;
}

/** Media facade for other modules (SDD 2, rule 5): describe, count and delete media. */
export class MediaCatalog {
  constructor(private readonly store: CatalogStore, private readonly storage: CatalogStorage) {}

  async describe(ids: readonly string[]): Promise<Map<string, MediaSummary>> {
    const rows = ids.length ? await this.store.findMany(ids) : [];
    return new Map(rows.map((r) => [r.id, this.summarise(r)]));
  }

  private summarise(r: CatalogRow): MediaSummary {
    const key = (kind: string) => r.variants.find((v) => v.kind === kind)?.storageKey;
    const publicImage = r.status === "APPROVED" && r.purpose !== "ATTACHMENT" && key("PUBLIC_1600") && key("THUMB_400");
    return {
      id: r.id, ownerId: r.ownerId, purpose: r.purpose, status: r.status, width: r.width, height: r.height,
      urls: publicImage
        ? {
            large: this.storage.publicUrl(key("PUBLIC_1600")!),
            thumb: this.storage.publicUrl(key("THUMB_400")!),
            watermarked: key("WATERMARKED_1600") ? this.storage.publicUrl(key("WATERMARKED_1600")!) : null,
          }
        : null,
    };
  }

  /**
   * Owner deletion (SAD 16): leaves public delivery at once; variants, original and any
   * quarantined upload are deleted now. Restricted media cannot be deleted by its owner.
   */
  async deleteOwned(ownerId: string, id: string): Promise<void> {
    const [row] = await this.store.findMany([id]);
    if (!row || row.ownerId !== ownerId) throw new NotFoundError("Media");
    if (row.status === "DELETED") return;
    const asset = MediaAsset.restore({ ...row, contentType: null });
    asset.delete();
    if (!(await this.store.markDeleted(id, row.version))) return;
    const bucket = row.purpose === "ATTACHMENT" ? "attachments" : "public-media";
    for (const v of row.variants) await this.storage.delete(bucket, v.storageKey);
    if (row.originalKey) await this.storage.delete("originals", row.originalKey);
    await this.storage.delete("quarantine", row.quarantineKey);
  }
}
