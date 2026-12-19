import { NotFoundError, type Clock } from "@ibm/shared";
import { Project, utcDate } from "../domain/project.js";
import type { AuthorAccounts, IllustratorStanding, ProjectParticipants, ProjectRecord, ProjectsStore } from "./ports.js";
import type { ProjectActor } from "./projects.js";

/** How much of a project a caller may see (FR-PROJ-04, D-12). */
export type ProjectAccess = "owner" | "full" | "teaser";

export interface ProjectView {
  access: ProjectAccess;
  project: ProjectRecord;
  authorName: string;
}

export interface DiscoveryFilters {
  styleId?: string;
  genreId?: string;
  ageGroupId?: string;
  q?: string;
  budgetMaxAtMost?: number;
  currency?: string;
}

export const MAX_PAGE = 50;
export const DEFAULT_PAGE = 20;

/** Opaque cursor over (publishedAt, id), newest first (SDD 5.1 pagination). */
export function encodeCursor(p: { publishedAt: Date | null; id: string }): string {
  return Buffer.from(`${p.publishedAt?.toISOString() ?? ""}|${p.id}`).toString("base64url");
}

export function decodeCursor(c: string | undefined): { publishedAt: Date; id: string } | undefined {
  if (!c) return undefined;
  const [at, id] = Buffer.from(c, "base64url").toString("utf8").split("|");
  const publishedAt = new Date(at ?? "");
  if (!id || Number.isNaN(publishedAt.getTime())) return undefined;
  return { publishedAt, id };
}

/**
 * Project discovery (FR-PROJ-04). Anyone sees a teaser of public, open projects; approved
 * illustrators also see the full brief; owners see everything; illustrators taking part in a
 * project (invited, considered or selected) see it even when it is private or matched.
 */
export class ProjectDiscovery {
  constructor(
    private readonly store: ProjectsStore,
    private readonly illustrators: IllustratorStanding,
    private readonly accounts: AuthorAccounts,
    private readonly clock: Clock,
    private readonly participants?: ProjectParticipants,
  ) {}

  async list(filters: DiscoveryFilters, limit: number, cursor: string | undefined): Promise<{ items: ProjectView[]; nextCursor: string | null }> {
    const size = Math.min(Math.max(1, limit), MAX_PAGE);
    const rows = await this.store.listDiscoverable({ ...filters, today: utcDate(this.clock.now()), limit: size + 1, after: decodeCursor(cursor) });
    const page = rows.slice(0, size);
    const items: ProjectView[] = [];
    for (const p of page) {
      const author = await this.activeAuthor(p.authorId);
      // A suspended or deleted author's projects leave discovery (D-23 register: suspension hides projects).
      if (author) items.push({ access: "teaser", project: p, authorName: author });
    }
    return { items, nextCursor: rows.length > size ? encodeCursor(page[page.length - 1]!) : null };
  }

  async view(actor: ProjectActor | null, id: string): Promise<ProjectView> {
    const p = await this.store.get(id);
    if (!p) throw new NotFoundError("Project");
    if (actor && p.authorId === actor.userId) {
      const me = await this.accounts.get(actor.userId);
      return { access: "owner", project: p, authorName: me?.displayName ?? "" };
    }
    // Invited, considered and selected illustrators keep the full brief, private or not (FR-PROJ-04).
    if (actor?.role === "ILLUSTRATOR" && p.status !== "DRAFT" && (await this.participants?.isParticipant(p.id, actor.userId))) {
      const author = await this.accounts.get(p.authorId);
      if (author?.status === "ACTIVE") return { access: "full", project: p, authorName: author.displayName };
    }
    const discoverable = Project.restore({ ...p }).isDiscoverable(this.clock.now());
    const author = discoverable ? await this.activeAuthor(p.authorId) : null;
    // Not found rather than forbidden: drafts and private projects must not be confirmed to exist.
    if (!author) throw new NotFoundError("Project");
    const full = actor?.role === "ILLUSTRATOR" && (await this.illustrators.isApproved(actor.userId));
    return { access: full ? "full" : "teaser", project: p, authorName: author };
  }

  private async activeAuthor(userId: string): Promise<string | null> {
    const a = await this.accounts.get(userId);
    return a && a.status === "ACTIVE" ? a.displayName : null;
  }
}
