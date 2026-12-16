import { describe, expect, it } from "vitest";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";

describe("Argon2PasswordHasher", () => {
  const h = new Argon2PasswordHasher();
  it("hashes with Argon2id at the required cost and verifies", async () => {
    const stored = await h.hash("violet-kite-harbour-9");
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await h.verify(stored, "violet-kite-harbour-9")).toBe(true);
    expect(await h.verify(stored, "wrong-password-here")).toBe(false);
    expect(await h.verify("garbage", "x")).toBe(false);
  });
});

describe("CryptoTokenFactory", () => {
  it("issues 256-bit tokens and stores only a SHA-256 hash", () => {
    const f = new CryptoTokenFactory();
    const t = f.issue(1000, new Date(0));
    expect(Buffer.from(t.raw, "base64url")).toHaveLength(32);
    expect(t.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(t.hash).toBe(f.hashOf(t.raw));
    expect(t.expiresAt).toEqual(new Date(1000));
  });
});
