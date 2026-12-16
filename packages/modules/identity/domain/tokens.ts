/** Token lifetimes (SAD section 14). */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

/** A single-use token. Only the hash is stored; the raw value goes to the user once. */
export interface IssuedToken {
  raw: string;
  hash: string;
  expiresAt: Date;
}

export interface StoredToken {
  expiresAt: Date;
  usedAt: Date | null;
}

export function isTokenUsable(token: StoredToken, now: Date): boolean {
  return token.usedAt === null && now < token.expiresAt;
}
