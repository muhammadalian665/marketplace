import { ForbiddenError, NotFoundError, RuleViolationError, StaleVersionError, uuidv7, ValidationError, type Clock } from "@ibm/shared";
import { Project, type ProjectState } from "../domain/project.js";
import { ProjectEvents, type AuthorProfileRows, type ProjectDetails, type ProjectRecord, type ProjectsStore, type ProjectTaxonomy } from "./ports.js";

/** Who is acting; mirrors the parts of the session principal this service needs. */
export interface ProjectActor {
  userId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  emailVerified: boolean;
}

const MAX_STYLES = 10;

function toState(r: ProjectRecord): ProjectState {
  return {
    id: r.id,
    authorId: r.authorId,
    status: r.status,
    visibility: r.visibility,
    moderationStatus: r.moderationStatus,
    budgetMin: r.budgetMin,
    budgetMax: r.budgetMax,
    pageCount: r.pageCount,
    deadline: r.deadline,
    closeReason: r.closeReason,
    version: r.version,
  };
}

/** Domain rule failures on ranges become field errors the form can show (D-45). */
function rangesAsFieldErrors(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    if (!(e instanceof RuleViolationError)) throw e;
    const field = /page/i.test(e.message) ? "pageCount" : "budgetMax";
    throw new ValidationError([{ field, message: e.message }]);
  }
}

/**
 * Projects (FR-PROJ-01, FR-PROJ-02): authors create drafts, edit them and publish.
 * Edits after publishing are versioned (FR-PROJ-03) and come with the versions slice.
 */
export class Projects {
  constructor(
    private readonly store: ProjectsStore,
    private readonly taxonomy: ProjectTaxonomy,
    private readonly authors: AuthorProfileRows,
    private readonly clock: Clock,
  ) {}

  async create(actor: ProjectActor, details: ProjectDetails): Promise<ProjectRecord> {
    this.requireAuthor(actor);
    await this.validate(details);
    const id = uuidv7();
    rangesAsFieldErrors(() =>
      Project.createDraft({ id, authorId: actor.userId, visibility: details.visibility, budgetMin: details.budgetMin, budgetMax: details.budgetMax, pageCount: details.pageCount, deadline: details.deadline }),
    );
    await this.authors.ensureExists(actor.userId);
    const now = this.clock.now();
    const record: ProjectRecord = {
      ...details,
      id,
      authorId: actor.userId,
      status: "DRAFT",
      moderationStatus: "VISIBLE",
      closeReason: null,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.insert(record);
    return record;
  }

  async listMine(actor: ProjectActor): Promise<ProjectRecord[]> {
    this.requireAuthor(actor);
    return this.store.listByAuthor(actor.userId);
  }

  /** The owner sees everything; teaser and candidate views come with the discovery slice (FR-PROJ-04). */
  async get(actor: ProjectActor, id: string): Promise<ProjectRecord> {
    return this.owned(actor, id);
  }

  /** Edit a draft freely; a draft has no candidates, so nothing is versioned or notified. */
  async editDraft(actor: ProjectActor, id: string, changes: Partial<ProjectDetails>, expectedVersion: number | null): Promise<ProjectRecord> {
    const current = await this.owned(actor, id);
    if (current.status !== "DRAFT")
      throw new RuleViolationError("FR-PROJ-03", "Published projects are edited with version history, which is not available yet.");
    if (expectedVersion !== null && expectedVersion !== current.version) throw new StaleVersionError();
    const next: ProjectRecord = { ...current, ...changes, version: current.version + 1, updatedAt: this.clock.now() };
    await this.validate(next);
    rangesAsFieldErrors(() => Project.restore(toState(current)).editMaterial({ budgetMin: next.budgetMin, budgetMax: next.budgetMax, pageCount: next.pageCount, deadline: next.deadline }));
    if (!(await this.store.update(next, current.version, []))) throw new StaleVersionError();
    return next;
  }

  /** DRAFT to OPEN (FR-PROJ-02); needs a verified email (SAD 165) and a deadline not in the past (D-76). */
  async publish(actor: ProjectActor, id: string): Promise<ProjectRecord> {
    const current = await this.owned(actor, id);
    if (!actor.emailVerified) throw new ForbiddenError("Confirm your email address before publishing a project.");
    const now = this.clock.now();
    const project = Project.restore(toState(current));
    try {
      project.publish(now);
    } catch (e) {
      if (e instanceof RuleViolationError) throw new ValidationError([{ field: "deadline", message: "Choose a delivery date that is not in the past." }]);
      throw e;
    }
    const next: ProjectRecord = { ...current, status: project.state.status, version: project.state.version, publishedAt: now, updatedAt: now };
    const saved = await this.store.update(next, current.version, [
      { type: ProjectEvents.Published, aggregateId: id, payload: { projectId: id, authorId: actor.userId, visibility: next.visibility } },
    ]);
    if (!saved) throw new StaleVersionError();
    return next;
  }

  private async owned(actor: ProjectActor, id: string): Promise<ProjectRecord> {
    const p = await this.store.get(id);
    // Not found rather than forbidden: other people's drafts must not be confirmed to exist.
    if (!p || p.authorId !== actor.userId) throw new NotFoundError("Project");
    return p;
  }

  private requireAuthor(actor: ProjectActor): void {
    if (actor.role !== "AUTHOR") throw new NotFoundError("Project");
  }

  private async validate(d: ProjectDetails): Promise<void> {
    if (d.styleIds.length === 0) throw new ValidationError([{ field: "styleIds", message: "Choose at least one style." }]);
    if (d.styleIds.length > MAX_STYLES) throw new ValidationError([{ field: "styleIds", message: `Choose at most ${MAX_STYLES} styles.` }]);
    await this.taxonomy.assertActive("styles", d.styleIds, "styleIds");
    await this.taxonomy.assertActive("genres", [d.genreId], "genreId");
    await this.taxonomy.assertActive("ageGroups", [d.ageGroupId], "ageGroupId");
  }
}
