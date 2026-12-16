import { type Clock, uuidv7, ValidationError } from "@ibm/shared";
import { assertAcceptablePassword } from "../domain/password-policy.js";
import { isTokenUsable, PASSWORD_RESET_TTL_MS } from "../domain/tokens.js";
import type { IdentityStore, PasswordHasher, Sealer, TokenFactory } from "./ports.js";

export const PasswordEvents = {
  ResetRequested: "identity.password-reset-requested",
  Changed: "identity.password-changed",
} as const;

/**
 * FR-AUTH-04, step 1. The caller always gets the same response whether or not the
 * email exists (SAD section 14); a token is issued only for accounts that can use it.
 */
export class RequestPasswordReset {
  constructor(
    private readonly store: IdentityStore,
    private readonly tokens: TokenFactory,
    private readonly sealer: Sealer,
    private readonly clock: Clock,
  ) {}

  async execute(email: string): Promise<void> {
    const now = this.clock.now();
    await this.store.transaction(async (uow) => {
      const user = await uow.findUserForPasswordReset(email.trim());
      if (!user || user.status === "SUSPENDED" || user.status === "DELETED") return;
      const token = this.tokens.issue(PASSWORD_RESET_TTL_MS, now);
      await uow.insertPasswordResetToken({ id: uuidv7(now.getTime()), userId: user.id, tokenHash: token.hash, expiresAt: token.expiresAt });
      await uow.emit([{
        type: PasswordEvents.ResetRequested, aggregateType: "user", aggregateId: user.id,
        payload: { userId: user.id, sealedToken: this.sealer.seal(token.raw), expiresAt: token.expiresAt.toISOString() },
        occurredAt: now,
      }]);
    });
  }
}

/** FR-AUTH-04, step 2: single-use, 30-minute token; all sessions are revoked (SAD section 14). */
export class ConfirmPasswordReset {
  constructor(
    private readonly store: IdentityStore,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenFactory,
    private readonly clock: Clock,
  ) {}

  async execute(rawToken: string, newPassword: string): Promise<void> {
    const now = this.clock.now();
    const invalid = () => new ValidationError([{ field: "token", message: "This link is invalid or has expired." }]);
    const hash = this.tokens.hashOf(rawToken);

    // Check the token before the slow hash, then again under lock in the transaction.
    const peek = await this.store.transaction((uow) => uow.findPasswordResetToken(hash));
    if (!peek || !isTokenUsable(peek, now)) throw invalid();
    const user = await this.store.transaction((uow) => uow.findUserForPasswordResetById(peek.userId));
    if (!user) throw invalid();
    assertAcceptablePassword(newPassword, { email: user.email, displayName: user.displayName });
    const passwordHash = await this.hasher.hash(newPassword);

    await this.store.transaction(async (uow) => {
      const t = await uow.findPasswordResetToken(hash);
      if (!t || !isTokenUsable(t, now)) throw invalid();
      await uow.markPasswordResetTokenUsed(t.id, now);
      await uow.setPassword(t.userId, passwordHash, now);
      await uow.revokeAllSessions(t.userId, now);
      await uow.emit([{ type: PasswordEvents.Changed, aggregateType: "user", aggregateId: t.userId, payload: { userId: t.userId, via: "reset" }, occurredAt: now }]);
    });
  }
}
