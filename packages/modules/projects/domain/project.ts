import { IllegalTransitionError, RuleViolationError, type Money } from "@ibm/shared";

/** Project lifecycle (D-31, D-77); moderation and visibility are separate columns (D-11, D-23). */
export type ProjectStatus = "DRAFT" | "OPEN" | "MATCHED" | "CLOSED";
export type ProjectVisibility = "PUBLIC" | "PRIVATE";
export type ProjectModerationStatus = "VISIBLE" | "UNDER_REVIEW" | "HIDDEN";
export type CloseReason = "COMPLETED" | "CLOSED_WITHOUT_MATCH" | "ACCOUNT_DELETED" | "REMOVED_BY_MODERATION";

const CLOSE_REASONS_BY_STATUS: Record<"OPEN" | "MATCHED", readonly CloseReason[]> = {
  OPEN: ["CLOSED_WITHOUT_MATCH", "ACCOUNT_DELETED", "REMOVED_BY_MODERATION"],
  MATCHED: ["COMPLETED", "ACCOUNT_DELETED", "REMOVED_BY_MODERATION"],
};

/** Fixed list of material fields (D-61). */
export const MATERIAL_FIELDS = ["budget", "currency", "deadline", "pageCount", "styles", "ageGroup", "genre"] as const;
export type MaterialField = (typeof MATERIAL_FIELDS)[number];

export interface ProjectState {
  id: string;
  authorId: string;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  moderationStatus: ProjectModerationStatus;
  budgetMin: Money;
  budgetMax: Money;
  pageCount: number;
  /** Delivery date, date-only "YYYY-MM-DD" (D-02, D-32). */
  deadline: string;
  closeReason: CloseReason | null;
  version: number;
}

/** "YYYY-MM-DD" of a timestamp in UTC. */
export function utcDate(at: Date): string {
  return at.toISOString().slice(0, 10);
}

export class Project {
  private constructor(private s: ProjectState) {}

  static restore(s: ProjectState): Project {
    return new Project({ ...s });
  }

  static createDraft(input: Omit<ProjectState, "status" | "moderationStatus" | "closeReason" | "version">): Project {
    Project.validateRanges(input.budgetMin, input.budgetMax, input.pageCount);
    return new Project({ ...input, status: "DRAFT", moderationStatus: "VISIBLE", closeReason: null, version: 1 });
  }

  private static validateRanges(min: Money, max: Money, pageCount: number): void {
    if (min.currency !== max.currency) throw new RuleViolationError("D-45", "Budget range must use one currency.");
    if (min.amountMinor > max.amountMinor) throw new RuleViolationError("D-45", "Budget minimum exceeds maximum.");
    if (!Number.isInteger(pageCount) || pageCount < 8 || pageCount > 200)
      throw new RuleViolationError("D-45", "Page count must be between 8 and 200.");
  }

  get state(): Readonly<ProjectState> {
    return this.s;
  }

  publish(now: Date): void {
    if (this.s.status !== "DRAFT") throw new IllegalTransitionError("Project", this.s.status, "be published");
    if (this.s.deadline < utcDate(now)) throw new RuleViolationError("D-76", "Deadline must not be in the past.");
    this.s.status = "OPEN";
    this.s.version++;
  }

  /** New applications and invitations allowed (D-76, D-85). */
  acceptsNewCandidates(now: Date): boolean {
    return this.s.status === "OPEN" && this.s.moderationStatus !== "HIDDEN" && this.s.deadline >= utcDate(now);
  }

  /** Discoverable in public search (SDD 11.1); author account check is done by the caller. */
  isDiscoverable(now: Date): boolean {
    return this.s.visibility === "PUBLIC" && this.acceptsNewCandidates(now) && this.s.moderationStatus === "VISIBLE";
  }

  markMatched(): void {
    if (this.s.status !== "OPEN") throw new IllegalTransitionError("Project", this.s.status, "be matched");
    if (this.s.moderationStatus === "HIDDEN") throw new RuleViolationError("D-85", "A hidden project cannot be matched.");
    this.s.status = "MATCHED";
    this.s.version++;
  }

  reopenAfterSelectionCancelled(): void {
    if (this.s.status !== "MATCHED") throw new IllegalTransitionError("Project", this.s.status, "return to OPEN");
    this.s.status = "OPEN";
    this.s.version++;
  }

  close(reason: CloseReason): void {
    const st = this.s.status;
    if (st !== "OPEN" && st !== "MATCHED") throw new IllegalTransitionError("Project", st, `close as ${reason}`);
    if (!CLOSE_REASONS_BY_STATUS[st].includes(reason))
      throw new IllegalTransitionError("Project", st, `close as ${reason}`);
    this.s.status = "CLOSED";
    this.s.closeReason = reason;
    this.s.version++;
  }

  /** Material edits allowed in OPEN and MATCHED, versioned and notified (D-61, D-75). */
  editMaterial(changes: Partial<Pick<ProjectState, "budgetMin" | "budgetMax" | "pageCount" | "deadline">>): MaterialField[] {
    const st = this.s.status;
    if (st !== "DRAFT" && st !== "OPEN" && st !== "MATCHED") throw new IllegalTransitionError("Project", st, "be edited");
    const next = { ...this.s, ...changes };
    Project.validateRanges(next.budgetMin, next.budgetMax, next.pageCount);
    const changed: MaterialField[] = [];
    if (changes.budgetMin || changes.budgetMax) {
      if (next.budgetMin.currency !== this.s.budgetMin.currency) changed.push("currency");
      changed.push("budget");
    }
    if (changes.pageCount !== undefined && changes.pageCount !== this.s.pageCount) changed.push("pageCount");
    if (changes.deadline !== undefined && changes.deadline !== this.s.deadline) changed.push("deadline");
    this.s = next;
    this.s.version++;
    return changed;
  }

  hide(): void {
    if (this.s.status === "CLOSED") throw new IllegalTransitionError("Project", this.s.status, "be hidden");
    this.s.moderationStatus = "HIDDEN";
    this.s.version++;
  }

  restoreVisibility(): void {
    if (this.s.moderationStatus !== "HIDDEN") throw new IllegalTransitionError("Project", this.s.moderationStatus, "be restored");
    this.s.moderationStatus = "VISIBLE";
    this.s.version++;
  }
}
