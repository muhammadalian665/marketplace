import { type Clock, NotFoundError, RuleViolationError, uuidv7, ValidationError } from "@ibm/shared";
import type { IdentityStore, MfaCrypto } from "./ports.js";

export const MfaEvents = { Enabled: "identity.mfa-enabled" } as const;

/** FR-AUTH-05: TOTP enrollment. Mandatory for administrators, optional for others (SAD 14). */
export class MfaEnrollment {
  constructor(private readonly store: IdentityStore, private readonly mfa: MfaCrypto, private readonly clock: Clock) {}

  /** Starts (or restarts) enrollment. Refused once MFA is confirmed. */
  async start(userId: string): Promise<{ secret: string; provisioningUri: string }> {
    return this.store.transaction(async (uow) => {
      const existing = await uow.getMfaSecret(userId);
      if (existing?.confirmedAt) throw new RuleViolationError("mfa-already-enabled", "Multi-factor sign-in is already enabled.");
      const email = await uow.getUserEmail(userId);
      if (!email) throw new NotFoundError("User");
      const secret = this.mfa.newSecret();
      await uow.savePendingMfaSecret(userId, this.mfa.encryptSecret(secret));
      return { secret, provisioningUri: this.mfa.provisioningUri(secret, email) };
    });
  }

  /** Confirms with a first code; returns 10 recovery codes, shown once. The current session counts as verified. */
  async confirm(userId: string, sessionId: string, code: string): Promise<{ recoveryCodes: string[] }> {
    const now = this.clock.now();
    return this.store.transaction(async (uow) => {
      const s = await uow.getMfaSecret(userId);
      if (!s) throw new RuleViolationError("mfa-not-started", "Start enrollment first.");
      if (s.confirmedAt) throw new RuleViolationError("mfa-already-enabled", "Multi-factor sign-in is already enabled.");
      if (!this.mfa.verifyTotp(this.mfa.decryptSecret(s.secretEncrypted), code, now))
        throw new ValidationError([{ field: "code", message: "The code is not valid. Check your authenticator app's time." }]);
      await uow.confirmMfa(userId, now);
      const codes = this.mfa.newRecoveryCodes();
      await uow.replaceRecoveryCodes(userId, codes.hashes, () => uuidv7(now.getTime()));
      await uow.markSessionMfaVerified(sessionId);
      await uow.emit([{ type: MfaEvents.Enabled, aggregateType: "user", aggregateId: userId, payload: { userId }, occurredAt: now }]);
      return { recoveryCodes: codes.raw };
    });
  }
}
