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

export type RegistrableRole = "AUTHOR" | "ILLUSTRATOR";

export interface NewUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  role: RegistrableRole;
  timeZone: string;
}

export interface OutgoingEvent {
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
}

/** Work done inside one database transaction (SAD section 21). */
export interface IdentityUnitOfWork {
  emailExists(email: string): Promise<boolean>;
  /** Throws EmailTakenError if a concurrent registration took the email. */
  insertUser(user: NewUserRecord): Promise<void>;
  insertEmailVerificationToken(t: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  emit(events: OutgoingEvent[]): Promise<void>;
  /** Locks the token row for the rest of the transaction. */
  findEmailVerificationToken(tokenHash: string): Promise<{ id: string; userId: string; expiresAt: Date; usedAt: Date | null } | null>;
  markEmailVerificationTokenUsed(id: string, at: Date): Promise<void>;
  markEmailVerified(userId: string, at: Date): Promise<void>;
  findUserForSignIn(email: string): Promise<SignInUser | null>;
  reactivate(userId: string): Promise<void>;
  insertSession(s: NewSessionRecord): Promise<void>;
  revokeSession(tokenHash: string, at: Date): Promise<void>;
  findSessionWithUser(tokenHash: string): Promise<SessionWithUser | null>;
  touchSession(sessionId: string, userId: string, lastSeenAt: Date, idleExpiresAt: Date): Promise<void>;
  findUserForPasswordResetById(userId: string): Promise<{ email: string; displayName: string } | null>;
  findUserForPasswordReset(email: string): Promise<{ id: string; email: string; displayName: string; status: AccountStatus } | null>;
  insertPasswordResetToken(t: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  /** Locks the token row for the rest of the transaction. */
  findPasswordResetToken(tokenHash: string): Promise<{ id: string; userId: string; expiresAt: Date; usedAt: Date | null } | null>;
  markPasswordResetTokenUsed(id: string, at: Date): Promise<void>;
  /** Also invalidates every other unused reset token of the user. */
  setPassword(userId: string, passwordHash: string, at: Date): Promise<{ email: string; displayName: string }>;
  revokeAllSessions(userId: string, at: Date): Promise<number>;
  listActiveSessions(userId: string, now: Date): Promise<SessionSummary[]>;
  /** Revokes only if the session belongs to the user; returns whether one was revoked. */
  revokeOwnSession(userId: string, sessionId: string, at: Date): Promise<boolean>;
  getUserEmail(userId: string): Promise<string | null>;
  /** Locks the row for the rest of the transaction. */
  getMfaSecret(userId: string): Promise<{ secretEncrypted: string; confirmedAt: Date | null } | null>;
  savePendingMfaSecret(userId: string, secretEncrypted: string): Promise<void>;
  confirmMfa(userId: string, at: Date): Promise<void>;
  replaceRecoveryCodes(userId: string, hashes: string[], idFor: () => string): Promise<void>;
  /** Marks one unused code as used; returns whether a code matched. */
  useRecoveryCode(userId: string, codeHash: string, at: Date): Promise<boolean>;
  markSessionMfaVerified(sessionId: string): Promise<void>;
  updateAccountSettings(userId: string, changes: { displayName?: string; timeZone?: string }): Promise<{ displayName: string; timeZone: string }>;
  getAccountSettings(userId: string): Promise<{ email: string; displayName: string; timeZone: string } | null>;
  getPublicAccount(userId: string): Promise<{ displayName: string; status: AccountStatus } | null>;
}

export interface SessionSummary {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
  userAgent: string | null;
}

export interface SessionWithUser {
  sessionId: string;
  userId: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

export type AccountStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED" | "PENDING_DELETION" | "DELETED";

export interface SignInUser {
  id: string;
  passwordHash: string;
  role: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";
  status: AccountStatus;
  mfaEnabled: boolean;
}

export interface NewSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  mfaVerified: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
}

/**
 * Answers whether a PENDING_DELETION account came from a legitimate erasure request
 * (sign-in blocked) or a voluntarily scheduled deletion (sign-in allowed, D-89).
 * Implemented by the Privacy module.
 */
export interface DeletionStatusPort {
  isErasureRequest(userId: string): Promise<boolean>;
}

/** Limits on sign-in attempts per account and per IP (SAD section 15). */
export interface AttemptLimiter {
  signInAttempt(emailKey: string, ip: string): Promise<void>;
}

export interface IdentityStore {
  transaction<T>(fn: (uow: IdentityUnitOfWork) => Promise<T>): Promise<T>;
}

/** Seals secrets that travel through the outbox (raw tokens are never stored in plain text). */
export interface Sealer {
  seal(plain: string): string;
}

/** TOTP (RFC 6238) and recovery codes for multi-factor sign-in (FR-AUTH-05). */
export interface MfaCrypto {
  newSecret(): string;
  /** otpauth:// URI for authenticator apps. */
  provisioningUri(secret: string, accountName: string): string;
  verifyTotp(secret: string, code: string, now: Date): boolean;
  /** 10 single-use codes; returns raw codes (shown once) and their hashes (stored). */
  newRecoveryCodes(): { raw: string[]; hashes: string[] };
  hashRecoveryCode(code: string): string;
  /** Secrets are encrypted at rest. */
  encryptSecret(secret: string): string;
  decryptSecret(sealed: string): string;
}
