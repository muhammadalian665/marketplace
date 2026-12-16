import { type Clock, ValidationError } from "@ibm/shared";
import { isTokenUsable } from "../domain/tokens.js";
import type { IdentityStore, TokenFactory } from "./ports.js";

export const EmailVerifiedEvent = "identity.email-verified";

/** FR-AUTH-02: confirm the email with a single-use token valid for 24 hours. */
export class VerifyEmail {
  constructor(
    private readonly store: IdentityStore,
    private readonly tokens: TokenFactory,
    private readonly clock: Clock,
  ) {}

  async execute(rawToken: string): Promise<{ userId: string }> {
    const now = this.clock.now();
    const hash = this.tokens.hashOf(rawToken);
    return this.store.transaction(async (uow) => {
      const t = await uow.findEmailVerificationToken(hash);
      // One message for unknown, used and expired tokens: nothing to probe.
      if (!t || !isTokenUsable(t, now)) throw new ValidationError([{ field: "token", message: "This link is invalid or has expired." }]);
      await uow.markEmailVerificationTokenUsed(t.id, now);
      await uow.markEmailVerified(t.userId, now);
      await uow.emit([{ type: EmailVerifiedEvent, aggregateType: "user", aggregateId: t.userId, payload: { userId: t.userId }, occurredAt: now }]);
      return { userId: t.userId };
    });
  }
}
