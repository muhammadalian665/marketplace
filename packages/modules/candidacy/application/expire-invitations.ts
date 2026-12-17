import type { Clock } from "@ibm/shared";
import { Candidacy } from "../domain/candidacy.js";
import { CandidacyEvents, type CandidacyStore } from "./ports.js";

/** How many invitations one run handles; the next run (every 5 minutes) picks up the rest. */
const BATCH = 200;

/**
 * UC-15, FR-CAND-05: pending invitations expire 14 days after sending or at the project deadline
 * (D-16). Idempotent: an invitation already answered or expired is skipped, and a concurrent
 * answer wins because the save is version-checked.
 */
export class ExpireInvitations {
  constructor(
    private readonly store: CandidacyStore,
    private readonly clock: Clock,
  ) {}

  async run(): Promise<number> {
    const now = this.clock.now();
    let expired = 0;
    for (const record of await this.store.listWithDueInvitations(now, BATCH)) {
      const c = Candidacy.restore(record.state);
      const invitationId = c.pendingInvitation?.id;
      if (!c.expireIfDue(now)) continue;
      const saved = await this.store.save(c.state, record.state.version, c.pullTransitions(), "", [
        { type: CandidacyEvents.InvitationExpired, aggregateId: c.state.id, payload: { candidacyId: c.state.id, projectId: c.state.projectId, illustratorId: c.state.illustratorId, invitationId } },
      ]);
      if (saved) expired++;
    }
    return expired;
  }
}
