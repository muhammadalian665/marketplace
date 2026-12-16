import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { RateLimiter, SecretBox } from "@ibm/platform";
import { fixedClock, RuleViolationError, systemClock, ValidationError } from "@ibm/shared";
import { AuthenticateSession } from "../application/authenticate-session.js";
import { ConfirmPasswordReset, PasswordEvents, RequestPasswordReset } from "../application/password-reset.js";
import { RegisterUser } from "../application/register-user.js";
import { InvalidCredentialsError, SignIn } from "../application/sign-in.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";
import { BlockAllPendingDeletion, RateLimitedSignInAttempts } from "./sign-in-adapters.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("password reset (integration)", () => {
  const db = createPrismaClient();
  const store = new PrismaIdentityStore(db);
  const tokens = new CryptoTokenFactory();
  const hasher = new Argon2PasswordHasher();
  const box = new SecretBox("x".repeat(32));
  const request = new RequestPasswordReset(store, tokens, box, systemClock);
  const confirm = new ConfirmPasswordReset(store, hasher, tokens, systemClock);
  const signIn = new SignIn(store, hasher, tokens, new RateLimitedSignInAttempts(new RateLimiter(db)), new BlockAllPendingDeletion(), systemClock);
  const ip = () => `10.4.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const oldPw = "violet-kite-harbour-9";
  const newPw = "amber-lantern-meadow-4";
  afterAll(() => db.$disconnect());

  async function setup() {
    const email = `pr-${Date.now()}-${Math.random()}@example.com`;
    const { userId } = await new RegisterUser(store, hasher, tokens, box, systemClock).execute({ email, password: oldPw, displayName: "P", role: "AUTHOR" });
    const session = await signIn.execute({ email, password: oldPw, ip: ip(), userAgent: null });
    await request.execute(email);
    const ev = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: userId, type: PasswordEvents.ResetRequested } });
    return { email, userId, session: session.sessionToken, raw: box.open((ev.payload as { sealedToken: string }).sealedToken) };
  }

  it("changes the password once, revokes all sessions, and the old password stops working", async () => {
    const s = await setup();
    await confirm.execute(s.raw, newPw);
    expect(await new AuthenticateSession(store, tokens, systemClock).execute(s.session)).toBeNull();
    await expect(signIn.execute({ email: s.email, password: oldPw, ip: ip(), userAgent: null })).rejects.toThrow(InvalidCredentialsError);
    expect((await signIn.execute({ email: s.email, password: newPw, ip: ip(), userAgent: null })).userId).toBe(s.userId);
    await expect(confirm.execute(s.raw, "another-fresh-phrase-2")).rejects.toThrow(ValidationError);
  });

  it("refuses an expired token and a weak new password", async () => {
    const s = await setup();
    await expect(new ConfirmPasswordReset(store, hasher, tokens, fixedClock(new Date(Date.now() + 31 * 60_000))).execute(s.raw, newPw))
      .rejects.toThrow(ValidationError);
    await expect(confirm.execute(s.raw, "short")).rejects.toThrow(RuleViolationError);
  });

  it("behaves the same for an unknown email and creates nothing", async () => {
    const before = await db.passwordResetToken.count();
    await expect(request.execute(`nobody-${Date.now()}@example.com`)).resolves.toBeUndefined();
    expect(await db.passwordResetToken.count()).toBe(before);
  });
});
