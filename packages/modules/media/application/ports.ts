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
  /** Records the outcome of processing in the same transaction as the status change. */
  saveProcessing(id: string, outcome: ProcessingRecord): Promise<void>;
}

export interface ProcessingRecord {
  originalKey: string | null;
  screeningLabels: ScreeningResult["labels"] | null;
  screenedAt: Date | null;
  variants: { kind: EncodedVariant["kind"]; storageKey: string; width: number; height: number; bytes: number }[];
}

/** Watermark opt-in (D-35), answered by the Profiles module. */
export interface WatermarkLookup {
  watermarkTextFor(ownerId: string): Promise<string | null>;
}

/** The storage operations the upload flow needs (implemented by the platform S3 adapter). */
export interface UploadStorage {
  presignPut(bucket: "quarantine", key: string, contentType: string, contentLength: number): Promise<string>;
  size(bucket: "quarantine", key: string): Promise<number | null>;
}

/** Facts about an uploaded file, read from its content (SAD 16 stage 4). */
export interface InspectedImage {
  /** Detected from magic bytes; null if not JPEG, PNG or WebP. */
  type: "image/jpeg" | "image/png" | "image/webp" | null;
  width: number;
  height: number;
  bytes: number;
}

export interface EncodedVariant {
  kind: "PUBLIC_1600" | "THUMB_400" | "WATERMARKED_1600";
  body: Buffer;
  contentType: "image/webp";
  width: number;
  height: number;
}

/** Verification and re-encoding (SAD 16 stages 4-5); implemented with sharp. */
export interface ImageProcessor {
  inspect(file: Buffer): Promise<InspectedImage>;
  /** Re-encodes without metadata; the first variant is the one sent for screening. */
  variants(file: Buffer, opts: { watermarkText?: string }): Promise<EncodedVariant[]>;
}

export interface ScreeningResult {
  verdict: import("../domain/media-asset.js").ScreeningVerdict;
  /** Provider labels kept for admin review and appeals (D-36). */
  labels: { name: string; parent: string | null; confidence: number }[];
}

/** Image moderation provider behind a replaceable port (D-36, ADR-012). */
export interface ImageModerationPort {
  screen(image: Buffer): Promise<ScreeningResult>;
}
