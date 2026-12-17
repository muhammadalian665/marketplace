import { ForbiddenError, NotFoundError, RuleViolationError, StaleVersionError, type Clock } from "@ibm/shared";
import { Candidacy, type CandidacySource, type CandidacyStatus } from "../domain/candidacy.js";
import { CandidacyEvents, type CandidacyRecord, type CandidacyStore, type DisplayNames, type IllustratorStanding, type ProjectDirectory } from "./ports.js";

/** The parts of the session principal this service needs. */
export interface CandidacyActor {
  userId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  emailVerified: boolean;
}

/** What the project's author sees of each candidate. */
export interface CandidateView {
  id: string;
  status: CandidacyStatus;
  source: CandidacySource;
  illustratorId: string;
  illustratorName: string;
  message: string | null;
  createdAt: Date;
  version: number;
}

/** What an illustrator sees of their own candidacies (FR-CAND-11). */
export interface MyCandidacyView {
  id: string;
  status: CandidacyStatus;
  source: CandidacySource;
  projectId: string;
  projectTitle: string;
  message: string | null;
  createdAt: Date;
  version: number;
}

const MAX_MESSAGE = 5000;

/**
 * Candidacy use cases (FR-CAND-01, 08, 09, 11). Selection, invitations and cancellation come
 * with their own slices; the domain already models them.
 */
export class Candidacies {
  constructor(
    private readonly store: CandidacyStore,
    private readonly projects: ProjectDirectory,
    private readonly illustrators: IllustratorStanding,
    private readonly names: DisplayNames,
    private readonly clock: Clock,
  ) {}

  /** FR-CAND-01: an approved illustrator applies to an open project with an optional message. */
  async apply(actor: CandidacyActor, projectId: string, rawMessage: string | null): Promise<MyCandidacyView> {
    if (actor.role !== "ILLUSTRATOR") throw new ForbiddenError("Only illustrators can apply to projects.");
    if (!actor.emailVerified) throw new ForbiddenError("Confirm your email address before applying.");
    if (!(await this.illustrators.isApproved(actor.userId)))
      throw new ForbiddenError("Your profile must be approved before you can apply.");

    const now = this.clock.now();
    const project = await this.projects.get(projectId, now);
    // Private projects are reached through invitations only (D-13); until then they do not exist here.
    if (!project || project.status === "DRAFT" || project.visibility === "PRIVATE") throw new NotFoundError("Project");
    if (!project.acceptsNewCandidates) throw new RuleViolationError("D-76", "This project is not taking new applications.");

    const message = rawMessage?.trim() ? rawMessage.trim().slice(0, MAX_MESSAGE) : null;
    if (await this.store.findForPair(projectId, actor.userId))
      throw new RuleViolationError("D-59", "You already have a candidacy for this project.");

    const c = Candidacy.startByApplication(projectId, actor.userId, now);
    const saved = await this.store.insertApplication(c.state, message, c.pullTransitions(), actor.userId, [
      { type: CandidacyEvents.ApplicationSubmitted, aggregateId: c.state.id, payload: { candidacyId: c.state.id, projectId, illustratorId: actor.userId, authorId: project.authorId } },
    ]);
    if (!saved) throw new RuleViolationError("D-59", "You already have a candidacy for this project.");
    return { id: c.state.id, status: c.state.status, source: c.state.source, projectId, projectTitle: project.title, message, createdAt: now, version: c.state.version };
  }

  /** The author's view of who applied or was invited, newest first. */
  async listForProject(actor: CandidacyActor, projectId: string): Promise<CandidateView[]> {
    const project = await this.projects.get(projectId, this.clock.now());
    if (!project || project.authorId !== actor.userId) throw new NotFoundError("Project");
    const rows = await this.store.listByProject(projectId);
    return Promise.all(
      rows.map(async (r) => ({
        id: r.state.id,
        status: r.state.status,
        source: r.state.source,
        illustratorId: r.state.illustratorId,
        illustratorName: (await this.names.get(r.state.illustratorId))?.displayName ?? "Illustrator",
        message: r.message,
        createdAt: r.createdAt,
        version: r.state.version,
      })),
    );
  }

  /** FR-CAND-11: an illustrator's own candidacies, optionally one state only. */
  async listMine(actor: CandidacyActor, status?: CandidacyStatus): Promise<MyCandidacyView[]> {
    if (actor.role !== "ILLUSTRATOR") throw new NotFoundError("Candidacy");
    const now = this.clock.now();
    const rows = await this.store.listByIllustrator(actor.userId, status);
    return Promise.all(
      rows.map(async (r) => ({
        id: r.state.id,
        status: r.state.status,
        source: r.state.source,
        projectId: r.state.projectId,
        projectTitle: (await this.projects.get(r.state.projectId, now))?.title ?? "Project",
        message: r.message,
        createdAt: r.createdAt,
        version: r.state.version,
      })),
    );
  }

  /** FR-CAND-08: the author declines a candidate under consideration; final (D-30). */
  async reject(actor: CandidacyActor, candidacyId: string): Promise<CandidacyStatus> {
    const record = await this.load(candidacyId);
    const project = await this.projects.get(record.state.projectId, this.clock.now());
    if (!project || project.authorId !== actor.userId) throw new NotFoundError("Candidacy");
    const c = Candidacy.restore(record.state);
    c.reject(this.clock.now());
    await this.persist(record, c, actor.userId, CandidacyEvents.Rejected, project.authorId);
    return c.state.status;
  }

  /** FR-CAND-09: the illustrator withdraws while under consideration; final. */
  async withdraw(actor: CandidacyActor, candidacyId: string): Promise<CandidacyStatus> {
    const record = await this.load(candidacyId);
    if (record.state.illustratorId !== actor.userId) throw new NotFoundError("Candidacy");
    const project = await this.projects.get(record.state.projectId, this.clock.now());
    const c = Candidacy.restore(record.state);
    c.withdraw(this.clock.now());
    await this.persist(record, c, actor.userId, CandidacyEvents.Withdrawn, project?.authorId ?? null);
    return c.state.status;
  }

  private async load(id: string): Promise<CandidacyRecord> {
    const r = await this.store.get(id);
    if (!r) throw new NotFoundError("Candidacy");
    return r;
  }

  private async persist(record: CandidacyRecord, c: Candidacy, actorUserId: string, type: string, authorId: string | null): Promise<void> {
    const s = c.state;
    const saved = await this.store.save(s, record.state.version, c.pullTransitions(), actorUserId, [
      { type, aggregateId: s.id, payload: { candidacyId: s.id, projectId: s.projectId, illustratorId: s.illustratorId, authorId } },
    ]);
    if (!saved) throw new StaleVersionError();
  }
}
