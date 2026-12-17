import { Project } from "../domain/project.js";
import type { ProjectsStore } from "./ports.js";

/** What other modules may know about a project (facade for Candidacy and later Messaging). */
export interface ProjectSummary {
  id: string;
  authorId: string;
  title: string;
  status: "DRAFT" | "OPEN" | "MATCHED" | "CLOSED";
  visibility: "PUBLIC" | "PRIVATE";
  deadline: string;
  /** OPEN, not hidden, deadline not passed (D-76, D-85). */
  acceptsNewCandidates: boolean;
}

export class ProjectLookup {
  constructor(private readonly store: ProjectsStore) {}

  async get(id: string, now: Date): Promise<ProjectSummary | null> {
    const p = await this.store.get(id);
    if (!p) return null;
    return {
      id: p.id,
      authorId: p.authorId,
      title: p.title,
      status: p.status,
      visibility: p.visibility,
      deadline: p.deadline,
      acceptsNewCandidates: Project.restore({ ...p }).acceptsNewCandidates(now),
    };
  }
}
