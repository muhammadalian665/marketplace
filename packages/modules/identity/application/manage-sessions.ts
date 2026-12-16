import { type Clock, NotFoundError } from "@ibm/shared";
import type { IdentityStore, SessionSummary } from "./ports.js";

/** FR-AUTH-06: show and revoke the user's active sessions. */
export class ManageSessions {
  constructor(private readonly store: IdentityStore, private readonly clock: Clock) {}

  list(userId: string, currentSessionId: string): Promise<(SessionSummary & { current: boolean })[]> {
    return this.store.transaction(async (uow) =>
      (await uow.listActiveSessions(userId, this.clock.now())).map((s) => ({ ...s, current: s.id === currentSessionId })),
    );
  }

  /** Another user's session is reported as not found, never as forbidden (SAD 14). */
  async revoke(userId: string, sessionId: string): Promise<void> {
    const revoked = await this.store.transaction((uow) => uow.revokeOwnSession(userId, sessionId, this.clock.now()));
    if (!revoked) throw new NotFoundError("Session");
  }
}
