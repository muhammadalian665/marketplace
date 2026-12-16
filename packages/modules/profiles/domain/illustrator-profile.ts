import { IllegalTransitionError, RuleViolationError, type Money } from "@ibm/shared";

/** Admin-controlled review status, separate from owner-controlled visibility (D-07). */
export type ReviewStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
export type ProfileVisibility = "VISIBLE" | "HIDDEN";
/** D-47. */
export type Availability = "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";

/** Minimum approved portfolio images to submit and to appear in search (D-87, BRULE-01). */
export const MIN_PORTFOLIO_IMAGES = 6;
export const MAX_PORTFOLIO_IMAGES = 20;

export interface IllustratorProfileState {
  userId: string;
  bio: string | null;
  country: string | null;
  styleIds: string[];
  genreIds: string[];
  ageGroupIds: string[];
  /** Typical price for a standard 32-page picture book (D-44). */
  priceMin32: Money | null;
  priceMax32: Money | null;
  /** Shown, never filtered on (D-44). */
  perSpreadRate: Money | null;
  availability: Availability;
  availableFrom: string | null;
  /** Self-reported; not a ranking factor (D-49). */
  booksIllustrated: number | null;
  watermarkOptIn: boolean;
  reviewStatus: ReviewStatus;
  rejectionReason: string | null;
  visibility: ProfileVisibility;
  version: number;
}

export type IllustratorProfileEdit = Partial<Pick<IllustratorProfileState,
  "bio" | "country" | "styleIds" | "genreIds" | "ageGroupIds" | "priceMin32" | "priceMax32" | "perSpreadRate"
  | "availability" | "availableFrom" | "booksIllustrated" | "watermarkOptIn" | "visibility">>;

export class IllustratorProfile {
  private constructor(private s: IllustratorProfileState) {}

  static create(userId: string): IllustratorProfile {
    return new IllustratorProfile({
      userId, bio: null, country: null, styleIds: [], genreIds: [], ageGroupIds: [], priceMin32: null, priceMax32: null,
      perSpreadRate: null, availability: "AVAILABLE", availableFrom: null, booksIllustrated: null, watermarkOptIn: false,
      reviewStatus: "DRAFT", rejectionReason: null, visibility: "VISIBLE", version: 1,
    });
  }

  static restore(s: IllustratorProfileState): IllustratorProfile {
    return new IllustratorProfile({ ...s, styleIds: [...s.styleIds], genreIds: [...s.genreIds], ageGroupIds: [...s.ageGroupIds] });
  }

  get state(): Readonly<IllustratorProfileState> {
    return this.s;
  }

  /** Owner edits (FR-PROF-02, FR-PROF-05). Visibility never changes review status (D-07). */
  edit(changes: IllustratorProfileEdit): void {
    const next = { ...this.s, ...changes };
    IllustratorProfile.validate(next);
    this.s = { ...next, version: this.s.version + 1 };
  }

  private static validate(s: IllustratorProfileState): void {
    const { priceMin32: min, priceMax32: max, perSpreadRate } = s;
    if ((min === null) !== (max === null)) throw new RuleViolationError("D-44", "Give both a minimum and a maximum 32-page price.");
    if (min && max) {
      if (min.currency !== max.currency) throw new RuleViolationError("D-44", "Price range must use one currency.");
      if (min.amountMinor > max.amountMinor) throw new RuleViolationError("D-44", "Minimum price exceeds maximum.");
    }
    if (perSpreadRate && min && perSpreadRate.currency !== min.currency)
      throw new RuleViolationError("D-44", "Per-spread rate must use the same currency as the price range.");
    if (s.booksIllustrated !== null && (!Number.isInteger(s.booksIllustrated) || s.booksIllustrated < 0 || s.booksIllustrated > 10_000))
      throw new RuleViolationError("D-49", "Books illustrated must be a whole number.");
    if (s.availableFrom !== null && !/^\d{4}-\d{2}-\d{2}$/.test(s.availableFrom))
      throw new RuleViolationError("D-47", "Available-from must be a date.");
  }

  /** What a profile needs before review (BRULE-01): taxonomy, prices and enough approved images. */
  missingForSubmission(approvedPortfolioImages: number): string[] {
    const missing: string[] = [];
    if (!this.s.bio?.trim()) missing.push("bio");
    if (!this.s.country) missing.push("country");
    if (this.s.styleIds.length === 0) missing.push("styles");
    if (this.s.genreIds.length === 0) missing.push("genres");
    if (this.s.ageGroupIds.length === 0) missing.push("ageGroups");
    if (!this.s.priceMin32) missing.push("price");
    if (approvedPortfolioImages < MIN_PORTFOLIO_IMAGES) missing.push("portfolio");
    return missing;
  }

  /** FR-PROF-04: submit, or resubmit after rejection (D-08). */
  submitForReview(approvedPortfolioImages: number): void {
    if (this.s.reviewStatus !== "DRAFT" && this.s.reviewStatus !== "REJECTED")
      throw new IllegalTransitionError("Illustrator profile", this.s.reviewStatus, "be submitted for review");
    const missing = this.missingForSubmission(approvedPortfolioImages);
    if (missing.length > 0) throw new RuleViolationError("BRULE-01", `Profile is incomplete: ${missing.join(", ")}.`);
    this.s = { ...this.s, reviewStatus: "PENDING_REVIEW", version: this.s.version + 1 };
  }

  /** Administrator decision (FR-MOD-01). */
  approve(): void {
    this.requirePending("be approved");
    this.s = { ...this.s, reviewStatus: "APPROVED", rejectionReason: null, version: this.s.version + 1 };
  }

  /** Rejection always carries a reason the illustrator can see (D-08). */
  reject(reason: string): void {
    this.requirePending("be rejected");
    if (!reason.trim()) throw new RuleViolationError("D-08", "A rejection needs a reason.");
    this.s = { ...this.s, reviewStatus: "REJECTED", rejectionReason: reason.trim(), version: this.s.version + 1 };
  }

  private requirePending(action: string): void {
    if (this.s.reviewStatus !== "PENDING_REVIEW") throw new IllegalTransitionError("Illustrator profile", this.s.reviewStatus, action);
  }

  /**
   * Public listing needs APPROVED and VISIBLE (D-07) plus enough approved images
   * (D-87); the account must also be ACTIVE, which the caller checks (BRULE-02).
   */
  isPubliclyListable(approvedPortfolioImages: number): boolean {
    return this.s.reviewStatus === "APPROVED" && this.s.visibility === "VISIBLE" && approvedPortfolioImages >= MIN_PORTFOLIO_IMAGES;
  }

  /** Only approved, visible illustrators may apply or be invited (D-08, BRULE-02). */
  canTakePartInCandidacy(): boolean {
    return this.s.reviewStatus === "APPROVED" && this.s.visibility === "VISIBLE";
  }
}
