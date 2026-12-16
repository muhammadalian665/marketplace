import type { Clock } from "@ibm/shared";
import { isSessionValid, touchedIdleExpiry } from "../domain/session-policy.js";
import type { AccountStatus, IdentityStore, TokenFactory } from "./ports.js";

/** The signed-in caller, attached to each request. */
export interface Principal {
  userId: string;
  sessionId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  accountStatus: AccountStatus;
  emailVerified: boolean;
  /** Administrators always; others once they enable MFA (SAD 14). */
  mfaRequired: boolean;
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

/** Writes to the session at most once a minute; idle expiry slides with use. */
const TOUCH_EVERY_MS = 60_000;

/** Resolves a session cookie to a Principal, or null if missing, expired or revoked (SAD 14). */
export class AuthenticateSession {
  constructor(private readonly store: IdentityStore, private readonly tokens: TokenFactory, private readonly clock: Clock) {}

  async execute(rawToken: string | undefined): Promise<Principal | null> {
    if (!rawToken || rawToken.length > 100) return null;
    const now = this.clock.now();
    return this.store.transaction(async (uow) => {
      const s = await uow.findSessionWithUser(this.tokens.hashOf(rawToken));
      if (!s || !isSessionValid(s, now)) return null;
      if (s.accountStatus === "SUSPENDED" || s.accountStatus === "DELETED") return null;
      if (now.getTime() - s.lastSeenAt.getTime() >= TOUCH_EVERY_MS)
        await uow.touchSession(s.sessionId, s.userId, now, touchedIdleExpiry(s.role, s, now));
      return {
        userId: s.userId, sessionId: s.sessionId, role: s.role, accountStatus: s.accountStatus,
        emailVerified: s.emailVerified, mfaRequired: s.role === "ADMINISTRATOR" || s.mfaEnabled,
        mfaEnabled: s.mfaEnabled, mfaVerified: s.mfaVerified,
      };
    });
  }
}
