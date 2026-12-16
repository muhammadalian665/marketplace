import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { RateLimiter, SecretBox } from "@ibm/platform";
import { fixedClock, systemClock } from "@ibm/shared";
import { AuthenticateSession } from "../application/authenticate-session.js";
import { RegisterUser } from "../application/register-user.js";
import { SignIn, SignOut } from "../application/sign-in.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";
import { BlockAllPendingDeletion, RateLimitedSignInAttempts } from "./sign-in-adapters.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("AuthenticateSession (integration)", () => {
  const db = createPrismaClient();
  const store = new PrismaIdentityStore(db);
  const tokens = new CryptoTokenFactory();
  const hasher = new Argon2PasswordHasher();
  afterAll(() => db.$disconnect());

  async function session(): Promise<{ token: string; userId: string }> {
    const email = `as-${Date.now()}-${Math.random()}@example.com`;
    const password = "violet-kite-harbour-9";
    const { userId } = await new RegisterUser(store, hasher, tokens, new SecretBox("x".repeat(32)), systemClock).execute({ email, password, displayName: "A", role: "ILLUSTRATOR" });
    const r = await new SignIn(store, hasher, tokens, new RateLimitedSignInAttempts(new RateLimiter(db)), new BlockAllPendingDeletion(), systemClock)
      .execute({ email, password, ip: `10.6.${Math.floor(Math.random() * 250)}.1`, userAgent: null });
    return { token: r.sessionToken, userId };
  }

  it("resolves a valid session and records activity after a minute", async () => {
    const { token, userId } = await session();
    const p = await new AuthenticateSession(store, tokens, systemClock).execute(token);
    expect(p).toMatchObject({ userId, role: "ILLUSTRATOR", emailVerified: false, mfaVerified: false });
    const later = new Date(Date.now() + 5 * 60_000);
    await new AuthenticateSession(store, tokens, fixedClock(later)).execute(token);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).lastActiveAt).toEqual(later);
  });

  it("returns null after idle expiry, revocation, suspension or for junk", async () => {
    const auth = new AuthenticateSession(store, tokens, systemClock);
    const a = await session();
    expect(await new AuthenticateSession(store, tokens, fixedClock(new Date(Date.now() + 8 * 86_400_000))).execute(a.token)).toBeNull();
    const b = await session();
    await new SignOut(store, tokens, systemClock).execute(b.token);
    expect(await auth.execute(b.token)).toBeNull();
    const c = await session();
    await db.user.update({ where: { id: c.userId }, data: { status: "SUSPENDED" } });
    expect(await auth.execute(c.token)).toBeNull();
    expect(await auth.execute("junk")).toBeNull();
    expect(await auth.execute(undefined)).toBeNull();
  });
});
