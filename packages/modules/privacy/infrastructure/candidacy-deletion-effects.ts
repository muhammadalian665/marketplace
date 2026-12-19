import type { CloseProject, Candidacies, Selections } from "../../candidacy/index.js";
import type { DeletionEffects } from "../application/erasure.js";

/** Account deletion reuses the ordinary candidacy outcomes, so candidates and authors are told as usual (D-67). */
export class CandidacyDeletionEffects implements DeletionEffects {
  constructor(private readonly closer: CloseProject, private readonly selections: Selections, private readonly candidacies: Candidacies) {}

  closeProject(authorId: string, projectId: string): Promise<void> {
    return this.closer.closeForAccountDeletion(authorId, projectId);
  }

  async stepBack(illustratorId: string, candidacyId: string): Promise<void> {
    await this.selections.cancel({ userId: illustratorId, role: "ILLUSTRATOR", emailVerified: true }, candidacyId);
  }

  async withdraw(illustratorId: string, candidacyId: string): Promise<void> {
    await this.candidacies.withdraw({ userId: illustratorId, role: "ILLUSTRATOR", emailVerified: true }, candidacyId);
  }

  async decline(illustratorId: string, invitationId: string): Promise<void> {
    await this.candidacies.respond({ userId: illustratorId, role: "ILLUSTRATOR", emailVerified: true }, invitationId, "decline");
  }
}
