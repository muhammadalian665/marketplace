import { type Clock, DomainError, uuidv7 } from "@ibm/shared";
import { newSessionTimes } from "../domain/session-policy.js";
import type { AttemptLimiter, DeletionStatusPort, IdentityStore, OutgoingEvent, PasswordHasher, TokenFactory } from "./ports.js";

export class InvalidCredentialsError extends DomainError {
  readonly type = "invalid-credentials";
  readonly status = 401 as const;
  constructor() {
    super("Email or password is incorrect.");
  }
}

export class AccountUnavailableError extends DomainError {
  readonly type = "account-unavailable";
  readonly status = 403 as const;
  constructor(reason: "suspended" | "deleting") {
    super(reason === "suspended" ? "This account is suspended." : "This account is being deleted.");
  }
}

export interface SignInInput {
  email: string;
  password: string;
  ip: string;
  userAgent: string | null;
}

export interface SignInResult {
  sessionToken: string;
  absoluteExpiresAt: Date;
  userId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  /** TOTP must be completed before the session can be used: always for administrators, and for users who enabled MFA (FR-AUTH-05). */
  mfaRequired: boolean;
  /** D-89: a voluntarily scheduled deletion can be cancelled during recovery. */
  pendingDeletion: boolean;
  reactivated: boolean;
}

export const IdentitySignInEvents = {
  SignedIn: "identity.signed-in",
  Reactivated: "identity.account-reactivated",
} as const;

/** FR-AUTH-03 with D-89 status rules. A new session per sign-in prevents fixation (SAD 14). */
export class SignIn {
  constructor(
    private readonly store: IdentityStore,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenFactory,
    private readonly limiter: AttemptLimiter,
    private readonly deletion: DeletionStatusPort,
    private readonly clock: Clock,
  ) {}

  async execute(input: SignInInput): Promise<SignInResult> {
    const email = input.email.trim();
    await this.limiter.signInAttempt(email.toLowerCase(), input.ip);

    const user = await this.store.transaction((uow) => uow.findUserForSignIn(email));
    if (!user || user.status === "DELETED") {
      await this.hasher.dummyVerify(input.password);
      throw new InvalidCredentialsError();
    }
    if (!(await this.hasher.verify(user.passwordHash, input.password))) throw new InvalidCredentialsError();

    // Status is revealed only after a correct password.
    if (user.status === "SUSPENDED") throw new AccountUnavailableError("suspended");
    if (user.status === "PENDING_DELETION" && (await this.deletion.isErasureRequest(user.id)))
      throw new AccountUnavailableError("deleting");

    const now = this.clock.now();
    const token = this.tokens.issue(0, now);
    const times = newSessionTimes(user.role, now);
    const reactivated = user.status === "DEACTIVATED";

    await this.store.transaction(async (uow) => {
      if (reactivated) await uow.reactivate(user.id);
      await uow.insertSession({
        id: uuidv7(now.getTime()), userId: user.id, tokenHash: token.hash, mfaVerified: false,
        userAgent: input.userAgent?.slice(0, 512) ?? null, ipAddress: input.ip || null, lastSeenAt: now, ...times,
      });
      const events: OutgoingEvent[] = [{ type: IdentitySignInEvents.SignedIn, aggregateType: "user", aggregateId: user.id, payload: { userId: user.id }, occurredAt: now }];
      if (reactivated) events.push({ type: IdentitySignInEvents.Reactivated, aggregateType: "user", aggregateId: user.id, payload: { userId: user.id }, occurredAt: now });
      await uow.emit(events);
    });

    return {
      sessionToken: token.raw, absoluteExpiresAt: times.absoluteExpiresAt, userId: user.id, role: user.role,
      mfaRequired: user.role === "ADMINISTRATOR" || user.mfaEnabled, pendingDeletion: user.status === "PENDING_DELETION", reactivated,
    };
  }
}

/** FR-AUTH-03: sign out revokes the current session. */
export class SignOut {
  constructor(private readonly store: IdentityStore, private readonly tokens: TokenFactory, private readonly clock: Clock) {}

  async execute(rawToken: string): Promise<void> {
    await this.store.transaction((uow) => uow.revokeSession(this.tokens.hashOf(rawToken), this.clock.now()));
  }
}
