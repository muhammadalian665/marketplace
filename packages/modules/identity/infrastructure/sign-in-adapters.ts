import { RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import type { AttemptLimiter, DeletionStatusPort } from "../application/ports.js";

/** Per-account and per-IP sign-in limits (SAD section 15). */
export class RateLimitedSignInAttempts implements AttemptLimiter {
  constructor(private readonly limiter: RateLimiter) {}

  async signInAttempt(emailKey: string, ip: string): Promise<void> {
    await this.limiter.enforce(`signin:ip:${ip}`, RATE_LIMITS.signInIp);
    await this.limiter.enforce(`signin:account:${emailKey}`, RATE_LIMITS.signInAccount);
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
