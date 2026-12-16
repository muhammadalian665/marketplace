import { IllegalTransitionError, RuleViolationError } from "@ibm/shared";

export type MediaPurpose = "PORTFOLIO" | "AVATAR" | "ATTACHMENT";
export type MediaStatus = "PENDING_UPLOAD" | "PENDING_SCAN" | "APPROVED" | "NEEDS_REVIEW" | "REJECTED" | "RESTRICTED" | "DELETED";
export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export const ALLOWED_TYPES: readonly ImageType[] = ["image/jpeg", "image/png", "image/webp"];
export const MAX_DIMENSION = 6000;

/** Size limits (D-34 portfolio 8 MB, D-37 attachments 5 MB). Avatars follow the portfolio limit. */
export const MAX_BYTES: Record<MediaPurpose, number> = {
  PORTFOLIO: 8 * 1024 * 1024,
  AVATAR: 8 * 1024 * 1024,
  ATTACHMENT: 5 * 1024 * 1024,
};

/** Quotas (D-34: 20 portfolio images; D-37: 3 attachments per message, enforced per message). */
export const PORTFOLIO_QUOTA = 20;

/** Screening outcome from the moderation provider (D-36, D-38). */
export type ScreeningVerdict = "SAFE" | "UNCERTAIN" | "PROHIBITED" | "SUSPECTED_CSAM";

export interface MediaAssetState {
  id: string;
  ownerId: string;
  purpose: MediaPurpose;
  status: MediaStatus;
  declaredBytes: number;
  contentType: ImageType | null;
  width: number | null;
  height: number | null;
  version: number;
}

export function assertUploadRequest(purpose: MediaPurpose, declaredBytes: number, declaredType: string): void {
  if (!ALLOWED_TYPES.includes(declaredType as ImageType))
    throw new RuleViolationError("D-34", "Only JPEG, PNG and WebP images are accepted.");
  if (!Number.isInteger(declaredBytes) || declaredBytes <= 0 || declaredBytes > MAX_BYTES[purpose])
    throw new RuleViolationError("D-34", `Images must be at most ${MAX_BYTES[purpose] / (1024 * 1024)} MB.`);
}

/** Pure lifecycle rules; storage and screening happen in the worker (SAD section 16). */
export class MediaAsset {
  private constructor(private s: MediaAssetState) {}

  static requested(id: string, ownerId: string, purpose: MediaPurpose, declaredBytes: number, declaredType: string): MediaAsset {
    assertUploadRequest(purpose, declaredBytes, declaredType);
    return new MediaAsset({ id, ownerId, purpose, status: "PENDING_UPLOAD", declaredBytes, contentType: null, width: null, height: null, version: 1 });
  }

  static restore(s: MediaAssetState): MediaAsset {
    return new MediaAsset({ ...s });
  }

  get state(): Readonly<MediaAssetState> {
    return this.s;
  }

  /** Stage 3: the client confirms the upload. */
  confirmUploaded(): void {
    this.require(["PENDING_UPLOAD"], "be confirmed");
    this.set({ status: "PENDING_SCAN" });
  }

  /**
   * Stage 4: verified by content (magic bytes), not by the declared type (NFR-SEC-04).
   * Returns false and rejects when the file fails verification.
   */
  verified(actual: { type: string | null; width: number; height: number; bytes: number }): boolean {
    this.require(["PENDING_SCAN"], "be verified");
    const ok = actual.type !== null && ALLOWED_TYPES.includes(actual.type as ImageType)
      && actual.bytes > 0 && actual.bytes <= MAX_BYTES[this.s.purpose]
      && actual.width > 0 && actual.height > 0 && actual.width <= MAX_DIMENSION && actual.height <= MAX_DIMENSION;
    if (!ok) {
      this.set({ status: "REJECTED" });
      return false;
    }
    this.set({ contentType: actual.type as ImageType, width: actual.width, height: actual.height });
    return true;
  }

  /** Stage 6: screening outcome (D-36, D-38). */
  screened(verdict: ScreeningVerdict): void {
    this.require(["PENDING_SCAN"], "be screened");
    const status: Record<ScreeningVerdict, MediaStatus> = {
      SAFE: "APPROVED", UNCERTAIN: "NEEDS_REVIEW", PROHIBITED: "REJECTED", SUSPECTED_CSAM: "RESTRICTED",
    };
    this.set({ status: status[verdict] });
  }

  /** Administrator decision on an uncertain result (FR-MOD-02). */
  reviewed(approve: boolean): void {
    this.require(["NEEDS_REVIEW"], "be reviewed");
    this.set({ status: approve ? "APPROVED" : "REJECTED" });
  }

  /** Owner deletion: leaves public delivery at once (SAD section 16). Restricted assets stay on the restricted path. */
  delete(): void {
    if (this.s.status === "RESTRICTED") throw new IllegalTransitionError("Media", "RESTRICTED", "be deleted by its owner");
    this.require(["PENDING_UPLOAD", "PENDING_SCAN", "APPROVED", "NEEDS_REVIEW", "REJECTED"], "be deleted");
    this.set({ status: "DELETED" });
  }

  /** BRULE-13: only APPROVED images are ever visible. */
  get isServable(): boolean {
    return this.s.status === "APPROVED";
  }

  private require(from: MediaStatus[], action: string): void {
    if (!from.includes(this.s.status)) throw new IllegalTransitionError("Media", this.s.status, action);
  }

  private set(patch: Partial<MediaAssetState>): void {
    this.s = { ...this.s, ...patch, version: this.s.version + 1 };
  }
}
