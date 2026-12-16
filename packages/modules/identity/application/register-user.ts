import { type Clock, uuidv7 } from "@ibm/shared";
import { assertAcceptablePassword } from "../domain/password-policy.js";
import { EMAIL_VERIFICATION_TTL_MS } from "../domain/tokens.js";
import { EmailTakenError } from "./errors.js";
import type { IdentityStore, PasswordHasher, RegistrableRole, Sealer, TokenFactory } from "./ports.js";

export interface RegisterUserInput {
  email: string;
  password: string;
  displayName: string;
  role: RegistrableRole;
  timeZone?: string;
}

export const IdentityEvents = {
  UserRegistered: "identity.user-registered",
  EmailVerificationRequested: "identity.email-verification-requested",
} as const;

/** UC-01 / FR-AUTH-01: register as Author or Illustrator; one role per account. */
export class RegisterUser {
  constructor(
    private readonly store: IdentityStore,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenFactory,
    private readonly sealer: Sealer,
    private readonly clock: Clock,
  ) {}

  async execute(input: RegisterUserInput): Promise<{ userId: string }> {
    const email = input.email.trim();
    const displayName = input.displayName.trim();
    assertAcceptablePassword(input.password, { email, displayName });
    const now = this.clock.now();

    // Hash outside the transaction: Argon2 is deliberately slow.
    const passwordHash = await this.hasher.hash(input.password);
    const userId = uuidv7(now.getTime());
    const token = this.tokens.issue(EMAIL_VERIFICATION_TTL_MS, now);

    await this.store.transaction(async (uow) => {
      if (await uow.emailExists(email)) throw new EmailTakenError();
      await uow.insertUser({ id: userId, email, passwordHash, displayName, role: input.role, timeZone: input.timeZone ?? "UTC" });
      await uow.insertEmailVerificationToken({ id: uuidv7(now.getTime()), userId, tokenHash: token.hash, expiresAt: token.expiresAt });
      await uow.emit([
        { type: IdentityEvents.UserRegistered, aggregateType: "user", aggregateId: userId, payload: { userId, role: input.role }, occurredAt: now },
        {
          type: IdentityEvents.EmailVerificationRequested, aggregateType: "user", aggregateId: userId,
          payload: { userId, sealedToken: this.sealer.seal(token.raw), expiresAt: token.expiresAt.toISOString() }, occurredAt: now,
        },
      ]);
    });
    return { userId };
  }
}
