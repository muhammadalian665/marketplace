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
   * Saves the record if its stored version is still `expectedVersion`, with any events in the
   * same transaction (ADR-009). Returns false when someone else changed it first.
   */
  update(record: ProjectRecord, expectedVersion: number, events: ProjectEvent[]): Promise<boolean>;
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
} as const;
