import { type Clock, RuleViolationError, ValidationError } from "@ibm/shared";
import type { IdentityStore, MfaCrypto } from "./ports.js";

export interface MfaLimiter {
  mfaAttempt(userId: string): Promise<void>;
}

export const MfaStepEvents = { RecoveryCodeUsed: "identity.mfa-recovery-code-used" } as const;

/** FR-AUTH-05: second step after password sign-in, with a TOTP code or a single-use recovery code. */
export class VerifySessionMfa {
  constructor(
    private readonly store: IdentityStore,
    private readonly mfa: MfaCrypto,
    private readonly limiter: MfaLimiter,
    private readonly clock: Clock,
  ) {}

  async execute(userId: string, sessionId: string, proof: { code?: string; recoveryCode?: string }): Promise<void> {
    await this.limiter.mfaAttempt(userId);
    const now = this.clock.now();
    const invalid = () => new ValidationError([{ field: proof.code ? "code" : "recoveryCode", message: "The code is not valid." }]);
    await this.store.transaction(async (uow) => {
      const s = await uow.getMfaSecret(userId);
      if (!s?.confirmedAt) throw new RuleViolationError("mfa-not-enabled", "Set up multi-factor sign-in first.");
      if (proof.code) {
        if (!this.mfa.verifyTotp(this.mfa.decryptSecret(s.secretEncrypted), proof.code, now)) throw invalid();
      } else if (proof.recoveryCode) {
        if (!(await uow.useRecoveryCode(userId, this.mfa.hashRecoveryCode(proof.recoveryCode), now))) throw invalid();
        await uow.emit([{ type: MfaStepEvents.RecoveryCodeUsed, aggregateType: "user", aggregateId: userId, payload: { userId }, occurredAt: now }]);
      } else {
        throw invalid();
      }
      await uow.markSessionMfaVerified(sessionId);
    });
  }
}
