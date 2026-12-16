import type { MediaAssetState, MediaPurpose } from "../domain/media-asset.js";

export interface StoredMediaAsset extends MediaAssetState {
  quarantineKey: string;
}

export interface MediaEvent {
  type: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
}

export interface MediaStore {
  transaction<T>(fn: (store: MediaStore) => Promise<T>): Promise<T>;
  insert(asset: StoredMediaAsset): Promise<void>;
  /** Locks the row. */
  find(id: string): Promise<StoredMediaAsset | null>;
  save(asset: MediaAssetState, expectedVersion: number): Promise<void>;
  /** Live assets that count against a quota: not rejected and not deleted. */
  countLive(ownerId: string, purpose: MediaPurpose): Promise<number>;
  emit(events: MediaEvent[]): Promise<void>;
}

/** The storage operations the upload flow needs (implemented by the platform S3 adapter). */
export interface UploadStorage {
  presignPut(bucket: "quarantine", key: string, contentType: string, contentLength: number): Promise<string>;
  size(bucket: "quarantine", key: string): Promise<number | null>;
}
