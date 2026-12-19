import { NotFoundError, RuleViolationError, ValidationError, uuidv7, type Clock } from "@ibm/shared";

export type ReportTarget = "PROFILE" | "PROJECT" | "IMAGE" | "MESSAGE";
export type ReportStatus = "OPEN" | "IN_REVIEW" | "ACTIONED" | "DISMISSED";
export const REPORT_REASONS = ["inappropriate", "spam", "harassment", "copyright", "child_safety", "other"] as const;

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetType: ReportTarget;
  targetId: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  outcome: string | null;
  createdAt: Date;
  /** Short description of the target for the queue (title, name or message excerpt). */
  targetLabel: string;
}

export interface ReportedMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: Date;
}

export interface ModerationStore {
  /** May this user report this target? Messages only by a participant of their conversation. */
  canReport(userId: string, type: ReportTarget, targetId: string): Promise<boolean>;
  insertReport(r: { id: string; reporterId: string; targetType: ReportTarget; targetId: string; reason: string; details: string | null }): Promise<void>;
  listReports(status: ReportStatus | null, limit: number): Promise<ReportRecord[]>;
  getReport(id: string): Promise<ReportRecord | null>;
  resolveReport(id: string, adminId: string, status: "ACTIONED" | "DISMISSED", outcome: string, at: Date): Promise<boolean>;
  setProjectModeration(adminId: string, projectId: string, status: "HIDDEN" | "VISIBLE", reason: string, reportId: string | null, at: Date): Promise<boolean>;
  setAccountSuspended(adminId: string, userId: string, suspended: boolean, reason: string, reportId: string | null, at: Date): Promise<boolean>;
  /** The reported message's conversation; the read is audited (D-22, FR-MOD-05). */
  conversationForReport(adminId: string, reportId: string, messageId: string, at: Date): Promise<ReportedMessage[]>;
}

/** UC-12: users report content; administrators review, act and resolve, every step audited (FR-MOD-03 to 05). */
export class Moderation {
  constructor(private readonly store: ModerationStore, private readonly clock: Clock) {}

  async report(reporterId: string, input: { targetType: ReportTarget; targetId: string; reason: string; details: string | null }): Promise<{ id: string }> {
    if (!(REPORT_REASONS as readonly string[]).includes(input.reason)) throw new ValidationError([{ field: "reason", message: "Choose a reason." }]);
    if (!(await this.store.canReport(reporterId, input.targetType, input.targetId))) throw new NotFoundError("Content");
    const id = uuidv7();
    await this.store.insertReport({ id, reporterId, ...input, details: input.details?.trim() || null });
    return { id };
  }

  listReports(status: ReportStatus | null): Promise<ReportRecord[]> {
    return this.store.listReports(status, 100);
  }

  async resolve(adminId: string, reportId: string, status: "ACTIONED" | "DISMISSED", outcome: string): Promise<void> {
    if (!outcome.trim()) throw new ValidationError([{ field: "outcome", message: "Record what was decided." }]);
    if (!(await this.store.resolveReport(reportId, adminId, status, outcome.trim(), this.clock.now())))
      throw new RuleViolationError("FR-MOD-03", "This report is already resolved or does not exist.");
  }

  /** FR-MOD-04, D-85: a hidden project leaves discovery, takes no new candidates and its conversations are read-only. */
  async moderateProject(adminId: string, projectId: string, action: "HIDE" | "RESTORE", reason: string, reportId: string | null): Promise<void> {
    if (!reason.trim()) throw new ValidationError([{ field: "reason", message: "Give a reason." }]);
    if (!(await this.store.setProjectModeration(adminId, projectId, action === "HIDE" ? "HIDDEN" : "VISIBLE", reason.trim(), reportId, this.clock.now())))
      throw new NotFoundError("Project");
  }

  /** FR-MOD-04, D-72: suspension signs the user out everywhere and blocks sign-in. */
  async suspend(adminId: string, userId: string, suspended: boolean, reason: string, reportId: string | null): Promise<void> {
    if (!reason.trim()) throw new ValidationError([{ field: "reason", message: "Give a reason." }]);
    if (userId === adminId) throw new RuleViolationError("FR-MOD-04", "You cannot suspend your own account.");
    if (!(await this.store.setAccountSuspended(adminId, userId, suspended, reason.trim(), reportId, this.clock.now())))
      throw new NotFoundError("User");
  }

  async reportedConversation(adminId: string, reportId: string): Promise<ReportedMessage[]> {
    const r = await this.store.getReport(reportId);
    if (!r || r.targetType !== "MESSAGE") throw new NotFoundError("Reported message");
    return this.store.conversationForReport(adminId, reportId, r.targetId, this.clock.now());
  }
}

export interface RestrictedMediaStore {
  /** Suspends the owner, signs them out and records a restricted moderation action, in one transaction. */
  suspendForRestrictedMedia(ownerId: string, mediaId: string, at: Date): Promise<void>;
}

/**
 * FR-MOD-06, D-38: an image screened as suspected child sexual abuse material is already on the
 * locked path with no thumbnails; its uploader is suspended at once and the record is restricted.
 * Reporting to the authorities is a manual, legally guided step outside the app.
 */
export class RestrictedMediaHandler {
  constructor(private readonly store: RestrictedMediaStore, private readonly clock: Clock) {}

  handle(ownerId: string, mediaId: string): Promise<void> {
    return this.store.suspendForRestrictedMedia(ownerId, mediaId, this.clock.now());
  }
}
