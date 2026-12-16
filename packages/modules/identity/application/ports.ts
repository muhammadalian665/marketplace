import type { IssuedToken } from "../domain/tokens.js";

/** Password hashing port; implemented with Argon2id in infrastructure (NFR-SEC-01). */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  /** Spends the same effort as a real verify, for unknown emails (no timing oracle). */
  dummyVerify(password: string): Promise<void>;
}

/** Random 256-bit tokens; only SHA-256 hashes are stored (SAD section 14). */
export interface TokenFactory {
  issue(ttlMs: number, now: Date): IssuedToken;
  hashOf(raw: string): string;
}
