import { NotFoundError, ValidationError, type Clock } from "@ibm/shared";
import { closeProjectWithCandidacies, type ProjectCloseReason } from "../domain/selection.js";
import type { CandidacyActor } from "./candidacies.js";
import { CandidacyEvents, type CandidacyEvent, type SelectionUnitOfWork } from "./ports.js";

const AUTHOR_REASONS: readonly ProjectCloseReason[] = ["COMPLETED", "CLOSED_WITHOUT_MATCH"];

/**
 * FR-PROJ-05 (D-77): the author closes a project with a reason. Open candidacies close by project,
 * pending invitations close, and every conversation becomes read-only (FR-MSG-05), in one transaction.
 */
export class CloseProject {
  constructor(private readonly uow: SelectionUnitOfWork, private readonly clock: Clock) {}

  /** D-67: deleting an author closes their open projects and notifies candidates. */
  async closeForAccountDeletion(authorId: string, projectId: string): Promise<void> {
    await this.closeAs({ userId: authorId, role: "AUTHOR", emailVerified: true }, projectId, "ACCOUNT_DELETED");
  }

  async close(actor: CandidacyActor, projectId: string, reason: ProjectCloseReason): Promise<{ projectId: string; status: "CLOSED"; closeReason: ProjectCloseReason; closedCandidacies: number }> {
    if (!AUTHOR_REASONS.includes(reason)) throw new ValidationError([{ field: "reason", message: "Choose why the project is closing." }]);
    return this.closeAs(actor, projectId, reason);
  }

  private async closeAs(actor: CandidacyActor, projectId: string, reason: ProjectCloseReason) {
    const result = await this.uow.run(projectId, async (ctx) => {
      if (ctx.project.authorId !== actor.userId) throw new NotFoundError("Project");
      const before = new Map(ctx.candidacies.map((c) => [c.state.id, c.state.status]));
      closeProjectWithCandidacies(ctx.project, ctx.candidacies, reason, this.clock.now());
      const closed = ctx.candidacies.filter((c) => c.state.status === "CLOSED_BY_PROJECT" && before.get(c.state.id) !== "CLOSED_BY_PROJECT");
      const events: CandidacyEvent[] = closed.map((c) => ({
        type: CandidacyEvents.ClosedByProject,
        aggregateId: c.state.id,
        payload: { projectId, candidacyId: c.state.id, illustratorId: c.state.illustratorId, reason },
      }));
      await ctx.commit({ selection: null, actorUserId: actor.userId, events });
      return { projectId, status: "CLOSED" as const, closeReason: reason, closedCandidacies: closed.length };
    });
    if (!result) throw new NotFoundError("Project");
    return result;
  }
}
