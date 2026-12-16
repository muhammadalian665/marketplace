import { IllegalTransitionError, RuleViolationError, uuidv7 } from "@ibm/shared";

/** D-71 states plus CLOSED_BY_MODERATION (A5, agreed as D-73). */
export type CandidacyStatus =
  | "AWAITING_RESPONSE"
  | "CONSIDERING"
  | "SELECTED"
  | "DECLINED_BY_ILLUSTRATOR"
  | "REJECTED_BY_AUTHOR"
  | "WITHDRAWN_BY_ILLUSTRATOR"
  | "CLOSED_WITHOUT_RESPONSE"
  | "CLOSED_BY_SELECTION"
  | "CLOSED_BY_PROJECT"
  | "CLOSED_BY_MODERATION"
  | "SELECTION_CANCELLED";

export type CandidacySource = "APPLICATION" | "INVITATION";

/** D-58 plus CLOSED_BY_PROJECT (A2) and CLOSED_BY_MODERATION (A5). */
export type InvitationStatus =
  | "PENDING"
  | "ACCEPTED"
  | "DECLINED"
  | "REVOKED_BY_AUTHOR"
  | "EXPIRED_BY_SYSTEM"
  | "CLOSED_BY_SELECTION"
  | "CLOSED_BY_PROJECT"
  | "CLOSED_BY_MODERATION";

export type TransitionActor = "AUTHOR" | "ILLUSTRATOR" | "SYSTEM" | "MODERATION";

export const ACTIVE_STATUSES: readonly CandidacyStatus[] = ["AWAITING_RESPONSE", "CONSIDERING", "SELECTED"];

export interface InvitationState {
  id: string;
  status: InvitationStatus;
  sentAt: Date;
  expiresAt: Date;
  respondedAt: Date | null;
}

export interface CandidacyTransition {
  from: CandidacyStatus | null;
  to: CandidacyStatus;
  event: string;
  actor: TransitionActor;
  at: Date;
}

export interface CandidacyState {
  id: string;
  projectId: string;
  illustratorId: string;
  status: CandidacyStatus;
  /** Immutable (D-71). */
  source: CandidacySource;
  /** Prior state recorded on closure by selection (D-29, A1). */
  closedFromStatus: CandidacyStatus | null;
  invitations: InvitationState[];
  version: number;
}

const INVITATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * D-16: 14 days after sending, or at the project deadline, whichever comes first.
 * The deadline is a date; it is treated as passed at the end of that UTC day (D-76).
 */
export function invitationExpiry(sentAt: Date, deadline: string): Date {
  const fourteenDays = new Date(sentAt.getTime() + INVITATION_TTL_MS);
  const endOfDeadline = new Date(`${deadline}T00:00:00.000Z`);
  endOfDeadline.setUTCDate(endOfDeadline.getUTCDate() + 1);
  return fourteenDays < endOfDeadline ? fourteenDays : endOfDeadline;
}

export class Candidacy {
  private readonly pending: CandidacyTransition[] = [];

  private constructor(private s: CandidacyState) {}

  static restore(s: CandidacyState): Candidacy {
    return new Candidacy({ ...s, invitations: s.invitations.map((i) => ({ ...i })) });
  }

  static startByApplication(projectId: string, illustratorId: string, now: Date): Candidacy {
    const c = new Candidacy({
      id: uuidv7(now.getTime()),
      projectId,
      illustratorId,
      status: "CONSIDERING",
      source: "APPLICATION",
      closedFromStatus: null,
      invitations: [],
      version: 1,
    });
    c.record(null, "CONSIDERING", "APPLICATION_SUBMITTED", "ILLUSTRATOR", now);
    return c;
  }

  static startByInvitation(projectId: string, illustratorId: string, deadline: string, now: Date): Candidacy {
    const c = new Candidacy({
      id: uuidv7(now.getTime()),
      projectId,
      illustratorId,
      status: "AWAITING_RESPONSE",
      source: "INVITATION",
      closedFromStatus: null,
      invitations: [Candidacy.newInvitation(deadline, now)],
      version: 1,
    });
    c.record(null, "AWAITING_RESPONSE", "INVITATION_SENT", "AUTHOR", now);
    return c;
  }

  private static newInvitation(deadline: string, now: Date): InvitationState {
    return { id: uuidv7(now.getTime()), status: "PENDING", sentAt: now, expiresAt: invitationExpiry(now, deadline), respondedAt: null };
  }

  get state(): Readonly<CandidacyState> {
    return this.s;
  }

  get isActive(): boolean {
    return ACTIVE_STATUSES.includes(this.s.status);
  }

  get pendingInvitation(): InvitationState | undefined {
    return this.s.invitations.find((i) => i.status === "PENDING");
  }

  get latestInvitation(): InvitationState | undefined {
    return this.s.invitations[this.s.invitations.length - 1];
  }

  /** Transitions recorded since load, for candidacy_transitions and the outbox. */
  pullTransitions(): CandidacyTransition[] {
    return this.pending.splice(0);
  }

  // --- illustrator responses -------------------------------------------------

  acceptInvitation(now: Date): void {
    this.respondToInvitation("ACCEPTED", "CONSIDERING", "INVITATION_ACCEPTED", now);
  }

  /** D-59: applying while holding a pending invitation counts as accepting it. */
  applyWhileInvited(now: Date): void {
    this.respondToInvitation("ACCEPTED", "CONSIDERING", "APPLICATION_SUBMITTED_WHILE_INVITED", now);
  }

  declineInvitation(now: Date): void {
    this.respondToInvitation("DECLINED", "DECLINED_BY_ILLUSTRATOR", "INVITATION_DECLINED", now);
  }

  private respondToInvitation(inv: InvitationStatus, to: CandidacyStatus, event: string, now: Date): void {
    const pending = this.requirePending("respond to the invitation");
    // AC-FR-CAND-05-01: a response before expiresAt wins even if the expiry job has not run yet.
    if (now >= pending.expiresAt) throw new IllegalTransitionError("Invitation", "EXPIRED", "be answered");
    pending.status = inv;
    pending.respondedAt = now;
    this.move(to, event, "ILLUSTRATOR", now);
  }

  // --- author actions ---------------------------------------------------------

  revokeInvitation(now: Date): void {
    const pending = this.requirePending("revoke the invitation");
    pending.status = "REVOKED_BY_AUTHOR";
    pending.respondedAt = now;
    this.move("CLOSED_WITHOUT_RESPONSE", "INVITATION_REVOKED", "AUTHOR", now);
  }

  /** D-60, A3: re-invite only when the latest invitation expired. */
  reinvite(deadline: string, now: Date): void {
    if (this.s.status !== "CLOSED_WITHOUT_RESPONSE" || this.latestInvitation?.status !== "EXPIRED_BY_SYSTEM")
      throw new RuleViolationError("BRULE-09", "Re-invitation is allowed only after the latest invitation expired.");
    this.s.invitations.push(Candidacy.newInvitation(deadline, now));
    this.move("AWAITING_RESPONSE", "REINVITED", "AUTHOR", now);
  }

  select(now: Date): void {
    this.requireStatus("CONSIDERING", "be selected");
    this.move("SELECTED", "SELECTED", "AUTHOR", now);
  }

  reject(now: Date): void {
    this.requireStatus("CONSIDERING", "be rejected");
    this.move("REJECTED_BY_AUTHOR", "REJECTED", "AUTHOR", now);
  }

  withdraw(now: Date): void {
    this.requireStatus("CONSIDERING", "be withdrawn");
    this.move("WITHDRAWN_BY_ILLUSTRATOR", "WITHDRAWN", "ILLUSTRATOR", now);
  }

  // --- system and cascade transitions -----------------------------------------

  /** Expiry job (UC-15). Returns false when there is nothing to expire (idempotent). */
  expireIfDue(now: Date): boolean {
    const pending = this.pendingInvitation;
    if (this.s.status !== "AWAITING_RESPONSE" || !pending || now < pending.expiresAt) return false;
    pending.status = "EXPIRED_BY_SYSTEM";
    this.move("CLOSED_WITHOUT_RESPONSE", "INVITATION_EXPIRED", "SYSTEM", now);
    return true;
  }

  /** Another illustrator selected (D-71, A1). Records the prior state. */
  closeBySelection(now: Date): void {
    const from = this.s.status;
    if (from !== "CONSIDERING" && from !== "AWAITING_RESPONSE")
      throw new IllegalTransitionError("Candidacy", from, "be closed by selection");
    this.closePendingInvitation("CLOSED_BY_SELECTION", now);
    this.s.closedFromStatus = from;
    this.move("CLOSED_BY_SELECTION", "CLOSED_BY_SELECTION", "AUTHOR", now);
  }

  /** D-29: reopen only candidacies closed by selection from CONSIDERING. */
  reopenAfterSelectionCancelled(now: Date): boolean {
    if (this.s.status !== "CLOSED_BY_SELECTION" || this.s.closedFromStatus !== "CONSIDERING") return false;
    this.s.closedFromStatus = null;
    this.move("CONSIDERING", "REOPENED", "SYSTEM", now);
    return true;
  }

  /** Author cancels, illustrator steps back, or moderation (D-10, D-17, D-72, A4). */
  cancelSelection(actor: "AUTHOR" | "ILLUSTRATOR" | "MODERATION", now: Date): void {
    this.requireStatus("SELECTED", "have its selection cancelled");
    this.move("SELECTION_CANCELLED", "SELECTION_CANCELLED", actor, now);
  }

  /** Project closed or removed. SELECTED stays as terminal success (A4). */
  closeByProject(now: Date): boolean {
    const from = this.s.status;
    if (from !== "CONSIDERING" && from !== "AWAITING_RESPONSE") return false;
    this.closePendingInvitation("CLOSED_BY_PROJECT", now);
    this.move("CLOSED_BY_PROJECT", "PROJECT_CLOSED", "SYSTEM", now);
    return true;
  }

  /** Illustrator suspended (D-72, A5). A SELECTED candidacy is cancelled instead. */
  closeByModeration(now: Date): boolean {
    const from = this.s.status;
    if (from !== "CONSIDERING" && from !== "AWAITING_RESPONSE") return false;
    this.closePendingInvitation("CLOSED_BY_MODERATION", now);
    this.move("CLOSED_BY_MODERATION", "ILLUSTRATOR_SUSPENDED", "MODERATION", now);
    return true;
  }

  // --- helpers ---------------------------------------------------------------

  private closePendingInvitation(status: InvitationStatus, now: Date): void {
    const pending = this.pendingInvitation;
    if (pending) {
      pending.status = status;
      pending.respondedAt = now;
    }
  }

  private requirePending(action: string): InvitationState {
    const pending = this.pendingInvitation;
    if (this.s.status !== "AWAITING_RESPONSE" || !pending)
      throw new IllegalTransitionError("Candidacy", this.s.status, action);
    return pending;
  }

  private requireStatus(expected: CandidacyStatus, action: string): void {
    if (this.s.status !== expected) throw new IllegalTransitionError("Candidacy", this.s.status, action);
  }

  private move(to: CandidacyStatus, event: string, actor: TransitionActor, at: Date): void {
    const from = this.s.status;
    this.s.status = to;
    this.s.version++;
    this.record(from, to, event, actor, at);
  }

  private record(from: CandidacyStatus | null, to: CandidacyStatus, event: string, actor: TransitionActor, at: Date): void {
    this.pending.push({ from, to, event, actor, at });
  }
}
