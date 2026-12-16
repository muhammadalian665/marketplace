import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { SecretBox } from "@ibm/platform";
import { RuleViolationError, systemClock } from "@ibm/shared";
import { RegisterUser, IdentityEvents } from "../application/register-user.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("RegisterUser (integration)", () => {
  const db = createPrismaClient();
  const box = new SecretBox("x".repeat(32));
  const tokens = new CryptoTokenFactory();
  const register = new RegisterUser(new PrismaIdentityStore(db), new Argon2PasswordHasher(), tokens, box, systemClock);
  const email = `reg-${Date.now()}@example.com`;
  afterAll(() => db.$disconnect());

  it("creates the user, a hashed verification token and sealed outbox events", async () => {
    const { userId } = await register.execute({ email, password: "violet-kite-harbour-9", displayName: "Reg Test", role: "AUTHOR" });
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ role: "AUTHOR", status: "ACTIVE", emailVerifiedAt: null });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);

    const events = await db.outboxEvent.findMany({ where: { aggregateId: userId }, orderBy: { id: "asc" } });
    expect(events.map((e) => e.type)).toEqual([IdentityEvents.UserRegistered, IdentityEvents.EmailVerificationRequested]);
    const raw = box.open((events[1]!.payload as { sealedToken: string }).sealedToken);
    const stored = await db.emailVerificationToken.findFirstOrThrow({ where: { userId } });
    expect(stored.tokenHash).toBe(tokens.hashOf(raw));
    expect(JSON.stringify(events)).not.toContain(raw);
  });

  it("refuses the same email in any letter case (D-88, citext)", async () => {
    await expect(register.execute({ email: email.toUpperCase(), password: "another-long-pass-7", displayName: "Dup", role: "ILLUSTRATOR" }))
      .rejects.toThrow(RuleViolationError);
  });
});
