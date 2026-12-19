import { ForbiddenError, NotFoundError, RuleViolationError, StaleVersionError, uuidv7, ValidationError, type Clock } from "@ibm/shared";
import { MATERIAL_FIELDS, Project, utcDate, type ProjectState } from "../domain/project.js";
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

  /** Edit a draft freely; a draft has no candidates, so nothing is versioned or notified. */
  async editDraft(actor: ProjectActor, id: string, changes: Partial<ProjectDetails>, expectedVersion: number | null): Promise<ProjectRecord> {
    const current = await this.owned(actor, id);
    if (expectedVersion !== null && expectedVersion !== current.version) throw new StaleVersionError();
    if (current.status === "OPEN" || current.status === "MATCHED") return this.editPublished(actor, current, changes);
    if (current.status !== "DRAFT") throw new RuleViolationError("D-31", "A closed project cannot be edited.");
    const next: ProjectRecord = { ...current, ...changes, version: current.version + 1, updatedAt: this.clock.now() };
    await this.validate(next);
    rangesAsFieldErrors(() => Project.restore(toState(current)).editMaterial({ budgetMin: next.budgetMin, budgetMax: next.budgetMax, pageCount: next.pageCount, deadline: next.deadline }));
    if (!(await this.store.update(next, current.version, []))) throw new StaleVersionError();
    return next;
  }

  /**
   * FR-PROJ-03, D-61: every edit of a published project is versioned. Material fields notify active
   * candidates and are locked once MATCHED; description edits are only marked as edited.
   */
  private async editPublished(actor: ProjectActor, current: ProjectRecord, changes: Partial<ProjectDetails>): Promise<ProjectRecord> {
    const now = this.clock.now();
    const next: ProjectRecord = { ...current, ...changes, version: current.version + 1, updatedAt: now };
    const changed = changedFields(current, next);
    if (changed.length === 0) return current;
    const material = changed.filter((f) => (MATERIAL_FIELDS as readonly string[]).includes(f));
    if (current.status === "MATCHED" && material.length > 0)
      throw new RuleViolationError("D-61", "Budget, dates, pages, styles, age group and genre are locked once an illustrator is selected.");
    await this.validate(next);
    rangesAsFieldErrors(() => Project.restore(toState(current)).editMaterial({ budgetMin: next.budgetMin, budgetMax: next.budgetMax, pageCount: next.pageCount, deadline: next.deadline }));
    if (changes.deadline !== undefined && next.deadline < utcDate(now))
      throw new ValidationError([{ field: "deadline", message: "Choose a delivery date that is not in the past." }]);
    const events = material.length
      ? [{ type: ProjectEvents.MaterialEdited, aggregateId: current.id, payload: { projectId: current.id, authorId: actor.userId, changedFields: material, versionNumber: next.version } }]
      : [];
    const snapshot = JSON.parse(JSON.stringify(next, jsonSafe)) as Record<string, unknown>;
    const saved = await this.store.update(next, current.version, events, { versionNumber: next.version, changedFields: changed, isMaterial: material.length > 0, editedBy: actor.userId, snapshot });
    if (!saved) throw new StaleVersionError();
    return next;
  }

  async history(actor: ProjectActor, id: string) {
    await this.owned(actor, id);
    return this.store.versions(id);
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

/** Money amounts may be BigInt; JSON needs plain values. */
const jsonSafe = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

/** Fields whose value changed, using the D-61 names for material fields. */
function changedFields(a: ProjectRecord, b: ProjectRecord): string[] {
  const out: string[] = [];
  const same = (x: unknown, y: unknown) => JSON.stringify(x, jsonSafe) === JSON.stringify(y, jsonSafe);
  if (a.budgetMin.currency !== b.budgetMin.currency) out.push("currency");
  if (!same(a.budgetMin, b.budgetMin) || !same(a.budgetMax, b.budgetMax)) out.push("budget");
  if (a.deadline !== b.deadline) out.push("deadline");
  if (a.pageCount !== b.pageCount) out.push("pageCount");
  if (!same([...a.styleIds].sort(), [...b.styleIds].sort())) out.push("styles");
  if (a.ageGroupId !== b.ageGroupId) out.push("ageGroup");
  if (a.genreId !== b.genreId) out.push("genre");
  for (const k of ["title", "publicSummary", "brief", "visibility"] as const) if (a[k] !== b[k]) out.push(k);
  return out;
}
