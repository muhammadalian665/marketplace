import type { ProjectForClosure } from "../domain/selection.js";
import type { Candidacy, CandidacyState, CandidacyStatus, CandidacyTransition } from "../domain/candidacy.js";
import type { ProjectForSelection, SelectionState } from "../domain/selection.js";

/** A candidacy as stored, with the application message when it started as one. */
export interface CandidacyRecord {
  state: CandidacyState;
  message: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CandidacyEvent {
  type: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

export interface CandidacyStore {
  get(id: string): Promise<CandidacyRecord | null>;
  findForPair(projectId: string, illustratorId: string): Promise<CandidacyRecord | null>;
  listByProject(projectId: string): Promise<CandidacyRecord[]>;
  listByIllustrator(illustratorId: string, status?: CandidacyStatus): Promise<CandidacyRecord[]>;
  /**
   * Inserts a candidacy started by an application, its message, transitions and events in one
   * transaction. Returns false when the (project, illustrator) pair already has one (D-59).
   */
  insertApplication(state: CandidacyState, message: string | null, transitions: CandidacyTransition[], actorUserId: string, events: CandidacyEvent[]): Promise<boolean>;
  findByInvitation(invitationId: string): Promise<CandidacyRecord | null>;
  /** Candidacies awaiting a response whose pending invitation expired by `now`, oldest first. */
  listWithDueInvitations(now: Date, limit: number): Promise<CandidacyRecord[]>;
  /** Inserts a candidacy started by an invitation, with its invitation, transitions and events (D-59). */
  /** The opening message, if any, becomes the conversation's first message (FR-CAND-02, D-20). */
  /** D-21: the illustrator blocked this author. */
  isBlocked(illustratorId: string, authorId: string): Promise<boolean>;
  insertInvitation(state: CandidacyState, transitions: CandidacyTransition[], actorUserId: string, openingMessage: string | null, events: CandidacyEvent[]): Promise<boolean>;
  /** Saves the state if its stored version is still `expectedVersion`, with transitions and events. */
  save(state: CandidacyState, expectedVersion: number, transitions: CandidacyTransition[], actorUserId: string, events: CandidacyEvent[]): Promise<boolean>;
}

/** The Projects facade: what candidacy rules need to know about a project. */
export interface ProjectDirectory {
  get(id: string, now: Date): Promise<{
    id: string;
    authorId: string;
    title: string;
    status: string;
    visibility: string;
    deadline: string;
    acceptsNewCandidates: boolean;
  } | null>;
}

/** The Profiles facade: whether an illustrator passed review (FR-CAND-01). */
export interface IllustratorStanding {
  isApproved(userId: string): Promise<boolean>;
}

/** The Identity facade: public display names, never emails. */
export interface DisplayNames {
  get(userId: string): Promise<{ displayName: string; status: string } | null>;
}

/** A project as selection sees it: the aggregate's transitions plus who owns it. */
export interface ProjectHandle extends ProjectForSelection, ProjectForClosure {
  readonly authorId: string;
  readonly title: string;
}

/** Everything one selection or cancellation reads and changes, under the project row lock. */
export interface SelectionContext {
  project: ProjectHandle;
  /** Every candidacy of the project, as aggregates. */
  candidacies: Candidacy[];
  /** The project's active (not cancelled) selection, if any. */
  activeSelection: SelectionState | null;
  /**
   * Writes the project and every changed candidacy (with transitions), the new or updated
   * selection, and the events, in the same transaction. Throws on a stale version.
   */
  commit(change: { selection: SelectionState | null; actorUserId: string; events: CandidacyEvent[] }): Promise<void>;
}

/**
 * Runs `fn` in one transaction with the project row locked (D-80, ADR-017), so two selections
 * of the same project are serialised. Resolves to null when the project does not exist.
 */
export interface SelectionUnitOfWork {
  run<T>(projectId: string, fn: (ctx: SelectionContext) => Promise<T>): Promise<T | null>;
}

export const CandidacyEvents = {
  ApplicationSubmitted: "ApplicationSubmitted",
  Rejected: "CandidacyRejected",
  Withdrawn: "CandidacyWithdrawn",
  IllustratorSelected: "IllustratorSelected",
  ClosedBySelection: "CandidacyClosedBySelection",
  SelectionCancelled: "SelectionCancelled",
  Reopened: "CandidacyReopened",
  InvitationSent: "InvitationSent",
  InvitationAccepted: "InvitationAccepted",
  InvitationDeclined: "InvitationDeclined",
  InvitationRevoked: "InvitationRevoked",
  InvitationExpired: "InvitationExpired",
  ClosedByProject: "CandidacyClosedByProject",
  ProjectClosed: "ProjectClosed",
} as const;
