import type { Money } from "@ibm/shared";
import type { CloseReason, ProjectModerationStatus, ProjectStatus, ProjectVisibility } from "../domain/project.js";

/** What an author writes about a project (FR-PROJ-01). */
export interface ProjectDetails {
  title: string;
  publicSummary: string;
  brief: string;
  ageGroupId: string;
  genreId: string;
  styleIds: string[];
  pageCount: number;
  budgetMin: Money;
  budgetMax: Money;
  /** Delivery date "YYYY-MM-DD" (D-32). */
  deadline: string;
  visibility: ProjectVisibility;
}

/** One row of a published project's edit history (FR-PROJ-03, D-61). */
export interface ProjectVersionEntry {
  versionNumber: number;
  changedFields: string[];
  isMaterial: boolean;
  editedBy: string;
  snapshot: Record<string, unknown>;
}

export interface ProjectRecord extends ProjectDetails {
  id: string;
  authorId: string;
  status: ProjectStatus;
  moderationStatus: ProjectModerationStatus;
  closeReason: CloseReason | null;
  publishedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectEvent {
  type: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

export interface ProjectsStore {
  insert(record: ProjectRecord): Promise<void>;
  get(id: string): Promise<ProjectRecord | null>;
  listByAuthor(authorId: string): Promise<ProjectRecord[]>;
  /**
   * Public, OPEN, visible projects whose deadline is today or later (SDD 11.1), newest published
   * first, after the given cursor. Author account status is checked by the caller.
   */
  listDiscoverable(q: DiscoveryQuery): Promise<ProjectRecord[]>;
  /**
   * Saves the record if its stored version is still `expectedVersion`, with any events in the
   * same transaction (ADR-009). Returns false when someone else changed it first.
   */
  update(record: ProjectRecord, expectedVersion: number, events: ProjectEvent[], version?: ProjectVersionEntry): Promise<boolean>;
  versions(projectId: string): Promise<(ProjectVersionEntry & { createdAt: Date })[]>;
}

export interface DiscoveryQuery {
  styleId?: string;
  genreId?: string;
  ageGroupId?: string;
  /** Full-text keywords over title, summary and brief (ADR-008). */
  q?: string;
  /** Budget window in minor units of `currency`; exact currency only until FX lands (FR-DISC-02). */
  budgetMaxAtMost?: number;
  currency?: string;
  /** "YYYY-MM-DD" in UTC; projects past their deadline leave discovery (D-76). */
  today: string;
  limit: number;
  after?: { publishedAt: Date; id: string };
}

/** Whether an illustrator passed review and may see full briefs (FR-PROJ-04, D-12); Profiles facade. */
export interface IllustratorStanding {
  isApproved(userId: string): Promise<boolean>;
}

/**
 * Whether an illustrator takes part in a project (invited, under consideration or selected), so
 * they see its full brief even when it is private or matched (FR-PROJ-04). Provided by the
 * Candidacy module; Projects does not depend on it.
 */
export interface ProjectParticipants {
  isParticipant(projectId: string, illustratorId: string): Promise<boolean>;
}

/** Author display name and account status, from the Identity facade (never the email). */
export interface AuthorAccounts {
  get(userId: string): Promise<{ displayName: string; status: string } | null>;
}

/** Taxonomy validation, provided by the Administration module's reference data. */
export interface ProjectTaxonomy {
  assertActive(kind: "styles" | "genres" | "ageGroups", ids: readonly string[], field?: string): Promise<void>;
}

/** The author's profile row must exist before a project can reference it (Profiles facade). */
export interface AuthorProfileRows {
  ensureExists(userId: string): Promise<void>;
}

export const ProjectEvents = {
  Published: "ProjectPublished",
  MaterialEdited: "ProjectMaterialEdited",
} as const;
