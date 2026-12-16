import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { RateLimiter, SecretBox } from "@ibm/platform";
import { RateLimitedError, systemClock } from "@ibm/shared";
import { RegisterUser } from "../application/register-user.js";
import { AccountUnavailableError, InvalidCredentialsError, SignIn, SignOut } from "../application/sign-in.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";
import { BlockAllPendingDeletion, RateLimitedSignInAttempts } from "./sign-in-adapters.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("SignIn (integration)", () => {
  const db = createPrismaClient();
  const store = new PrismaIdentityStore(db);
  const hasher = new Argon2PasswordHasher();
  const tokens = new CryptoTokenFactory();
  const signIn = new SignIn(store, hasher, tokens, new RateLimitedSignInAttempts(new RateLimiter(db)), new BlockAllPendingDeletion(), systemClock);
  const password = "violet-kite-harbour-9";
  const ip = () => `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  afterAll(() => db.$disconnect());

  async function user(role: "AUTHOR" | "ILLUSTRATOR" = "AUTHOR"): Promise<{ id: string; email: string }> {
    const email = `si-${Date.now()}-${Math.random()}@example.com`;
    const { userId } = await new RegisterUser(store, hasher, tokens, new SecretBox("x".repeat(32)), systemClock)
      .execute({ email, password, displayName: "S", role });
    return { id: userId, email };
  }

  it("creates a hashed session with user timeouts", async () => {
    const u = await user();
    const r = await signIn.execute({ email: u.email, password, ip: ip(), userAgent: "vitest" });
    const s = await db.session.findUniqueOrThrow({ where: { tokenHash: tokens.hashOf(r.sessionToken) } });
    expect(s.userId).toBe(u.id);
    expect(JSON.stringify(s)).not.toContain(r.sessionToken);
    expect(s.absoluteExpiresAt.getTime() - s.createdAt.getTime()).toBeGreaterThan(29 * 86_400_000);
    expect(r).toMatchObject({ mfaRequired: false, reactivated: false });
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const u = await user();
    await expect(signIn.execute({ email: u.email, password: "wrong-password-xx", ip: ip(), userAgent: null })).rejects.toThrow(InvalidCredentialsError);
    await expect(signIn.execute({ email: "nobody-here@example.com", password, ip: ip(), userAgent: null })).rejects.toThrow(InvalidCredentialsError);
  });

  it("applies D-89: reactivates DEACTIVATED, blocks SUSPENDED and PENDING_DELETION (safe default)", async () => {
    const a = await user();
    await db.user.update({ where: { id: a.id }, data: { status: "DEACTIVATED" } });
    expect((await signIn.execute({ email: a.email, password, ip: ip(), userAgent: null })).reactivated).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ACTIVE");

    const b = await user();
    await db.user.update({ where: { id: b.id }, data: { status: "SUSPENDED" } });
    await expect(signIn.execute({ email: b.email, password, ip: ip(), userAgent: null })).rejects.toThrow(AccountUnavailableError);

    const c = await user();
    await db.user.update({ where: { id: c.id }, data: { status: "PENDING_DELETION" } });
    await expect(signIn.execute({ email: c.email, password, ip: ip(), userAgent: null })).rejects.toThrow(AccountUnavailableError);
  });

  it("limits attempts to 10 per account per 15 minutes", async () => {
    const u = await user();
    const results: string[] = [];
    for (let i = 0; i < 11; i++) {
      results.push(await signIn.execute({ email: u.email, password: "wrong-password-xx", ip: ip(), userAgent: null }).then(() => "ok", (e) => e.constructor.name));
    }
    expect(results.slice(0, 10).every((r) => r === InvalidCredentialsError.name)).toBe(true);
    expect(results[10]).toBe(RateLimitedError.name);
  });

  it("sign-out revokes the session", async () => {
    const u = await user();
    const r = await signIn.execute({ email: u.email, password, ip: ip(), userAgent: null });
    await new SignOut(store, tokens, systemClock).execute(r.sessionToken);
    expect((await db.session.findUniqueOrThrow({ where: { tokenHash: tokens.hashOf(r.sessionToken) } })).revokedAt).not.toBeNull();
  });
});
