import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { SecretBox } from "@ibm/platform";
import { fixedClock, systemClock, ValidationError } from "@ibm/shared";
import { RegisterUser, IdentityEvents } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("VerifyEmail (integration)", () => {
  const db = createPrismaClient();
  const box = new SecretBox("x".repeat(32));
  const tokens = new CryptoTokenFactory();
  const store = new PrismaIdentityStore(db);
  afterAll(() => db.$disconnect());

  async function registered(): Promise<{ userId: string; raw: string }> {
    const r = new RegisterUser(store, new Argon2PasswordHasher(), tokens, box, systemClock);
    const { userId } = await r.execute({ email: `ver-${Date.now()}-${Math.random()}@example.com`, password: "violet-kite-harbour-9", displayName: "V", role: "AUTHOR" });
    const ev = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: userId, type: IdentityEvents.EmailVerificationRequested } });
    return { userId, raw: box.open((ev.payload as { sealedToken: string }).sealedToken) };
  }

  it("verifies once; the token cannot be reused", async () => {
    const { userId, raw } = await registered();
    const verify = new VerifyEmail(store, tokens, systemClock);
    await verify.execute(raw);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).emailVerifiedAt).not.toBeNull();
    await expect(verify.execute(raw)).rejects.toThrow(ValidationError);
  });

  it("refuses an expired token and an unknown token", async () => {
    const { raw } = await registered();
    const later = new VerifyEmail(store, tokens, fixedClock(new Date(Date.now() + 25 * 3600_000)));
    await expect(later.execute(raw)).rejects.toThrow(ValidationError);
    await expect(new VerifyEmail(store, tokens, systemClock).execute("nonsense")).rejects.toThrow(ValidationError);
  });
});
