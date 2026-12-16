import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, TotpMfaCrypto, totpAt } from "./totp.js";

describe("TOTP (RFC 6238 appendix B test vectors, SHA-1, 8 digits)", () => {
  const key = Buffer.from("12345678901234567890");
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("T=%i gives %s", (t, code) => expect(totpAt(key, Math.floor(t / 30), 8)).toBe(code));
});

describe("TotpMfaCrypto", () => {
  const mfa = new TotpMfaCrypto("x".repeat(32));
  it("round-trips base32", () => expect(base32Decode(base32Encode(Buffer.from("hello world!")))).toEqual(Buffer.from("hello world!")));

  it("accepts the current code and one step of drift, refuses older ones", () => {
    const secret = mfa.newSecret();
    const now = new Date("2026-12-16T10:00:15Z");
    const step = Math.floor(now.getTime() / 30000);
    const code = (d: number) => totpAt(base32Decode(secret), step + d);
    expect(mfa.verifyTotp(secret, code(0), now)).toBe(true);
    expect(mfa.verifyTotp(secret, code(-1), now)).toBe(true);
    expect(mfa.verifyTotp(secret, code(-2), now)).toBe(false);
    expect(mfa.verifyTotp(secret, "12345", now)).toBe(false);
  });

  it("encrypts the secret at rest and builds an otpauth URI", () => {
    const secret = mfa.newSecret();
    const sealed = mfa.encryptSecret(secret);
    expect(sealed).not.toContain(secret);
    expect(mfa.decryptSecret(sealed)).toBe(secret);
    expect(mfa.provisioningUri(secret, "admin@example.com")).toMatch(/^otpauth:\/\/totp\/.+secret=[A-Z2-7]+&issuer=/);
  });

  it("issues 10 distinct recovery codes, stored only as hashes", () => {
    const { raw, hashes } = mfa.newRecoveryCodes();
    expect(new Set(raw).size).toBe(10);
    expect(hashes[0]).toBe(mfa.hashRecoveryCode(` ${raw[0]!.toUpperCase()} `));
  });
});
