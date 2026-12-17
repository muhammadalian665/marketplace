import type { CandidacyState, CandidacyStatus, CandidacyTransition } from "../domain/candidacy.js";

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

export const CandidacyEvents = {
  ApplicationSubmitted: "ApplicationSubmitted",
  Rejected: "CandidacyRejected",
  Withdrawn: "CandidacyWithdrawn",
} as const;
