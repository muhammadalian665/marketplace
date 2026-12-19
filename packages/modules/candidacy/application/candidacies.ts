import { ForbiddenError, NotFoundError, RuleViolationError, StaleVersionError, ValidationError, type Clock } from "@ibm/shared";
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
  /** The pending invitation, so the author can revoke it (FR-CAND-04). */
  pendingInvitation: { id: string; expiresAt: Date } | null;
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
  /** The pending invitation, so the invitee can accept or decline it (FR-CAND-03). */
  pendingInvitation: { id: string; expiresAt: Date } | null;
}

const MAX_MESSAGE = 5000;

/**
 * Candidacy use cases: applications (FR-CAND-01), invitations (FR-CAND-02 to 04, 06), declining
 * (FR-CAND-08), withdrawing (FR-CAND-09) and listing (FR-CAND-11). Selection lives in Selections.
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
    const existing = project ? await this.store.findForPair(projectId, actor.userId) : null;
    const invited = existing?.state.status === "AWAITING_RESPONSE";
    // Private projects are reached through invitations only (D-13); otherwise they do not exist here.
    if (!project || project.status === "DRAFT" || (project.visibility === "PRIVATE" && !invited)) throw new NotFoundError("Project");
    if (!project.acceptsNewCandidates) throw new RuleViolationError("D-76", "This project is not taking new applications.");

    const message = rawMessage?.trim() ? rawMessage.trim().slice(0, MAX_MESSAGE) : null;
    if (existing && invited) {
      // D-59: applying while holding a pending invitation counts as accepting it.
      const c = Candidacy.restore(existing.state);
      c.applyWhileInvited(now);
      await this.persist(existing, c, actor.userId, CandidacyEvents.InvitationAccepted, project.authorId);
      return this.mine(existing, c, project.title);
    }
    if (existing) throw new RuleViolationError("D-59", "You already have a candidacy for this project.");

    const c = Candidacy.startByApplication(projectId, actor.userId, now);
    const saved = await this.store.insertApplication(c.state, message, c.pullTransitions(), actor.userId, [
      { type: CandidacyEvents.ApplicationSubmitted, aggregateId: c.state.id, payload: { candidacyId: c.state.id, projectId, illustratorId: actor.userId, authorId: project.authorId } },
    ]);
    if (!saved) throw new RuleViolationError("D-59", "You already have a candidacy for this project.");
    return { id: c.state.id, status: c.state.status, source: c.state.source, projectId, projectTitle: project.title, message, createdAt: now, version: c.state.version, pendingInvitation: null };
  }

  /** FR-CAND-02, FR-CAND-06: the author invites an approved illustrator, or re-invites after an expiry. */
  async invite(actor: CandidacyActor, projectId: string, illustratorId: string, openingMessage: string | null = null): Promise<CandidateView> {
    const now = this.clock.now();
    const project = await this.projects.get(projectId, now);
    if (!project || project.authorId !== actor.userId) throw new NotFoundError("Project");
    if (!actor.emailVerified) throw new ForbiddenError("Confirm your email address before inviting illustrators.");
    if (!project.acceptsNewCandidates) throw new RuleViolationError("D-76", "This project is not taking new candidates.");
    const account = await this.names.get(illustratorId);
    if (!account || account.status !== "ACTIVE" || !(await this.illustrators.isApproved(illustratorId)))
      throw new ValidationError([{ field: "illustratorId", message: "Only approved illustrators can be invited." }]);
    // D-21: a block looks like any other unavailable illustrator to the author.
    if (await this.store.isBlocked(illustratorId, actor.userId))
      throw new ValidationError([{ field: "illustratorId", message: "This illustrator is not available for invitations." }]);

    const existing = await this.store.findForPair(projectId, illustratorId);
    if (existing) {
      if (existing.state.status !== "CLOSED_WITHOUT_RESPONSE")
        throw new RuleViolationError("D-59", "This illustrator already has a candidacy for this project.");
      const c = Candidacy.restore(existing.state);
      c.reinvite(project.deadline, now);
      await this.persist(existing, c, actor.userId, CandidacyEvents.InvitationSent, project.authorId);
      return this.candidate(existing, c, account.displayName);
    }
    const c = Candidacy.startByInvitation(projectId, illustratorId, project.deadline, now);
    const opening = openingMessage?.trim() || null;
    const saved = await this.store.insertInvitation(c.state, c.pullTransitions(), actor.userId, opening, [
      { type: CandidacyEvents.InvitationSent, aggregateId: c.state.id, payload: { candidacyId: c.state.id, projectId, illustratorId, authorId: actor.userId, invitationId: c.state.invitations[0]!.id } },
    ]);
    if (!saved) throw new RuleViolationError("D-59", "This illustrator already has a candidacy for this project.");
    return this.candidate({ state: c.state, message: null, createdAt: now, updatedAt: now }, c, account.displayName);
  }

  /** FR-CAND-03: the invitee accepts (now under consideration) or declines (final). */
  async respond(actor: CandidacyActor, invitationId: string, answer: "accept" | "decline"): Promise<CandidacyStatus> {
    const record = await this.store.findByInvitation(invitationId);
    if (!record || record.state.illustratorId !== actor.userId) throw new NotFoundError("Invitation");
    const c = Candidacy.restore(record.state);
    if (c.pendingInvitation?.id !== invitationId) throw new RuleViolationError("FR-CAND-03", "This invitation is no longer open.");
    const now = this.clock.now();
    if (answer === "accept") c.acceptInvitation(now);
    else c.declineInvitation(now);
    const project = await this.projects.get(record.state.projectId, now);
    await this.persist(record, c, actor.userId, answer === "accept" ? CandidacyEvents.InvitationAccepted : CandidacyEvents.InvitationDeclined, project?.authorId ?? null);
    return c.state.status;
  }

  /** FR-CAND-04: the author withdraws a pending invitation. */
  async revoke(actor: CandidacyActor, invitationId: string): Promise<CandidacyStatus> {
    const record = await this.store.findByInvitation(invitationId);
    const project = record ? await this.projects.get(record.state.projectId, this.clock.now()) : null;
    if (!record || !project || project.authorId !== actor.userId) throw new NotFoundError("Invitation");
    const c = Candidacy.restore(record.state);
    if (c.pendingInvitation?.id !== invitationId) throw new RuleViolationError("FR-CAND-04", "This invitation is no longer open.");
    c.revokeInvitation(this.clock.now());
    await this.persist(record, c, actor.userId, CandidacyEvents.InvitationRevoked, project.authorId);
    return c.state.status;
  }

  private candidate(r: CandidacyRecord, c: Candidacy, illustratorName: string): CandidateView {
    const p = c.pendingInvitation;
    return {
      id: c.state.id, status: c.state.status, source: c.state.source, illustratorId: c.state.illustratorId, illustratorName,
      message: r.message, createdAt: r.createdAt, version: c.state.version, pendingInvitation: p ? { id: p.id, expiresAt: p.expiresAt } : null,
    };
  }

  private mine(r: CandidacyRecord, c: Candidacy, projectTitle: string): MyCandidacyView {
    const p = c.pendingInvitation;
    return {
      id: c.state.id, status: c.state.status, source: c.state.source, projectId: c.state.projectId, projectTitle,
      message: r.message, createdAt: r.createdAt, version: c.state.version, pendingInvitation: p ? { id: p.id, expiresAt: p.expiresAt } : null,
    };
  }

  /** The author's view of who applied or was invited, newest first. */
  async listForProject(actor: CandidacyActor, projectId: string): Promise<CandidateView[]> {
    const project = await this.projects.get(projectId, this.clock.now());
    if (!project || project.authorId !== actor.userId) throw new NotFoundError("Project");
    const rows = await this.store.listByProject(projectId);
    return Promise.all(rows.map(async (r) => this.candidate(r, Candidacy.restore(r.state), (await this.names.get(r.state.illustratorId))?.displayName ?? "Illustrator")));
  }

  /** FR-CAND-11: an illustrator's own candidacies, optionally one state only. */
  async listMine(actor: CandidacyActor, status?: CandidacyStatus): Promise<MyCandidacyView[]> {
    if (actor.role !== "ILLUSTRATOR") throw new NotFoundError("Candidacy");
    const now = this.clock.now();
    const rows = await this.store.listByIllustrator(actor.userId, status);
    return Promise.all(rows.map(async (r) => this.mine(r, Candidacy.restore(r.state), (await this.projects.get(r.state.projectId, now))?.title ?? "Project")));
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
