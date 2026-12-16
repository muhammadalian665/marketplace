import { RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import type { AttemptLimiter, DeletionStatusPort } from "../application/ports.js";
import type { MfaLimiter } from "../application/verify-session-mfa.js";

/** Per-account and per-IP sign-in limits (SAD section 15). */
export class RateLimitedSignInAttempts implements AttemptLimiter {
  constructor(private readonly limiter: RateLimiter) {}

  async signInAttempt(emailKey: string, ip: string): Promise<void> {
    await this.limiter.enforce(`signin:ip:${ip}`, RATE_LIMITS.signInIp);
    await this.limiter.enforce(`signin:account:${emailKey}`, RATE_LIMITS.signInAccount);
  }
}

/** MFA step attempts share the per-account sign-in limit: 10 per 15 minutes (SAD 15). */
export class RateLimitedMfaAttempts implements MfaLimiter {
  constructor(private readonly limiter: RateLimiter) {}

  async mfaAttempt(userId: string): Promise<void> {
    await this.limiter.enforce(`mfa:account:${userId}`, RATE_LIMITS.signInAccount);
  }
}

/**
 * Safe default until the Privacy module provides the real answer: every
 * PENDING_DELETION account is treated as an erasure request, so sign-in is blocked.
 */
export class BlockAllPendingDeletion implements DeletionStatusPort {
  async isErasureRequest(): Promise<boolean> {
    return true;
  }
}
