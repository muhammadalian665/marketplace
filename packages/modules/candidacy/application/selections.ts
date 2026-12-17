import { NotFoundError, RuleViolationError, type Clock } from "@ibm/shared";
import { cancelSelection, selectIllustrator, type SelectionCancelActor } from "../domain/selection.js";
import type { CandidacyActor } from "./candidacies.js";
import { CandidacyEvents, type CandidacyEvent, type CandidacyStore, type SelectionUnitOfWork } from "./ports.js";

export interface SelectionResult {
  candidacyId: string;
  projectId: string;
  projectStatus: string;
  /** Runner-ups whose candidacy reopened after a cancellation (D-29). */
  reopened: string[];
}

/**
 * Choosing one illustrator (UC-07, FR-CAND-07) and cancelling that choice (UC-08, FR-CAND-10).
 * Both run with the project row locked, so only one selection can win (D-80, ADR-017).
 */
export class Selections {
  constructor(
    private readonly store: CandidacyStore,
    private readonly uow: SelectionUnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** The author selects a CONSIDERING candidacy; every other active candidacy closes by selection. */
  async select(actor: CandidacyActor, candidacyId: string): Promise<SelectionResult> {
    const record = await this.store.get(candidacyId);
    if (!record) throw new NotFoundError("Candidacy");
    const projectId = record.state.projectId;
    const result = await this.uow.run(projectId, async (ctx) => {
      if (ctx.project.authorId !== actor.userId) throw new NotFoundError("Candidacy");
      const now = this.clock.now();
      const before = new Map(ctx.candidacies.map((c) => [c.state.id, c.state.status]));
      const selection = selectIllustrator(ctx.project, ctx.candidacies, candidacyId, now);
      const chosen = ctx.candidacies.find((c) => c.state.id === candidacyId)!;
      const events: CandidacyEvent[] = [
        { type: CandidacyEvents.IllustratorSelected, aggregateId: candidacyId, payload: { projectId, candidacyId, illustratorId: chosen.state.illustratorId, authorId: actor.userId } },
        ...ctx.candidacies
          .filter((c) => c.state.status === "CLOSED_BY_SELECTION" && before.get(c.state.id) !== "CLOSED_BY_SELECTION")
          .map((c) => ({ type: CandidacyEvents.ClosedBySelection, aggregateId: c.state.id, payload: { projectId, candidacyId: c.state.id, illustratorId: c.state.illustratorId } })),
      ];
      await ctx.commit({ selection, actorUserId: actor.userId, events });
      return { candidacyId, projectId, projectStatus: "MATCHED", reopened: [] };
    });
    if (!result) throw new NotFoundError("Candidacy");
    return result;
  }

  /** The author cancels, or the selected illustrator steps back; runner-ups reopen (D-29, D-72). */
  async cancel(actor: CandidacyActor, candidacyId: string): Promise<SelectionResult> {
    const record = await this.store.get(candidacyId);
    if (!record) throw new NotFoundError("Candidacy");
    const projectId = record.state.projectId;
    const result = await this.uow.run(projectId, async (ctx) => {
      const by: SelectionCancelActor | null =
        ctx.project.authorId === actor.userId ? "AUTHOR" : record.state.illustratorId === actor.userId ? "ILLUSTRATOR" : null;
      if (!by) throw new NotFoundError("Candidacy");
      const selection = ctx.activeSelection;
      if (!selection || selection.candidacyId !== candidacyId)
        throw new RuleViolationError("BRULE-04", "This illustrator is not the current selection.");
      const reopened = cancelSelection(ctx.project, ctx.candidacies, selection, by, this.clock.now());
      const selected = ctx.candidacies.find((c) => c.state.id === candidacyId)!;
      await ctx.commit({
        selection,
        actorUserId: actor.userId,
        events: [
          { type: CandidacyEvents.SelectionCancelled, aggregateId: candidacyId, payload: { projectId, candidacyId, illustratorId: selected.state.illustratorId, authorId: ctx.project.authorId, cancelledBy: by, reopened } },
          ...reopened.map((id) => ({ type: CandidacyEvents.Reopened, aggregateId: id, payload: { projectId, candidacyId: id } })),
        ],
      });
      return { candidacyId, projectId, projectStatus: "OPEN", reopened };
    });
    if (!result) throw new NotFoundError("Candidacy");
    return result;
  }
}
