import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { EmailTakenError } from "../application/errors.js";
import type { IdentityStore, IdentityUnitOfWork, NewSessionRecord, NewUserRecord, OutgoingEvent, SessionSummary, SessionWithUser, SignInUser } from "../application/ports.js";

class PrismaIdentityUnitOfWork implements IdentityUnitOfWork {
  constructor(private readonly tx: Tx) {}

  async emailExists(email: string): Promise<boolean> {
    return (await this.tx.user.count({ where: { email } })) > 0;
  }

  async insertUser(u: NewUserRecord): Promise<void> {
    try {
      await this.tx.user.create({ data: { ...u, status: "ACTIVE" } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new EmailTakenError();
      throw e;
    }
  }

  async insertEmailVerificationToken(t: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await this.tx.emailVerificationToken.create({ data: t });
  }

  async findEmailVerificationToken(tokenHash: string) {
    const rows = await this.tx.$queryRaw<{ id: string; user_id: string; expires_at: Date; used_at: Date | null }[]>`
      SELECT id, user_id, expires_at, used_at FROM email_verification_tokens WHERE token_hash = ${tokenHash} FOR UPDATE`;
    const r = rows[0];
    return r ? { id: r.id, userId: r.user_id, expiresAt: r.expires_at, usedAt: r.used_at } : null;
  }

  async markEmailVerificationTokenUsed(id: string, at: Date): Promise<void> {
    await this.tx.emailVerificationToken.update({ where: { id }, data: { usedAt: at } });
  }

  async markEmailVerified(userId: string, at: Date): Promise<void> {
    await this.tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: at } });
  }

  async findUserForSignIn(email: string): Promise<SignInUser | null> {
    const u = await this.tx.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, role: true, status: true, mfaSecret: { select: { confirmedAt: true } } },
    });
    return u ? { id: u.id, passwordHash: u.passwordHash, role: u.role, status: u.status, mfaEnabled: !!u.mfaSecret?.confirmedAt } : null;
  }

  async reactivate(userId: string): Promise<void> {
    await this.tx.user.updateMany({ where: { id: userId, status: "DEACTIVATED" }, data: { status: "ACTIVE" } });
  }

  async insertSession(s: NewSessionRecord): Promise<void> {
    await this.tx.session.create({ data: s });
  }

  async revokeSession(tokenHash: string, at: Date): Promise<void> {
    await this.tx.session.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: at } });
  }

  async findSessionWithUser(tokenHash: string): Promise<SessionWithUser | null> {
    const s = await this.tx.session.findUnique({
      where: { tokenHash },
      include: { user: { select: { role: true, status: true, emailVerifiedAt: true, mfaSecret: { select: { confirmedAt: true } } } } },
    });
    if (!s) return null;
    return {
      sessionId: s.id, userId: s.userId, role: s.user.role, accountStatus: s.user.status,
      emailVerified: s.user.emailVerifiedAt !== null, mfaEnabled: !!s.user.mfaSecret?.confirmedAt, mfaVerified: s.mfaVerified,
      lastSeenAt: s.lastSeenAt, idleExpiresAt: s.idleExpiresAt, absoluteExpiresAt: s.absoluteExpiresAt, revokedAt: s.revokedAt,
    };
  }

  async touchSession(sessionId: string, userId: string, lastSeenAt: Date, idleExpiresAt: Date): Promise<void> {
    await this.tx.session.update({ where: { id: sessionId }, data: { lastSeenAt, idleExpiresAt } });
    await this.tx.user.update({ where: { id: userId }, data: { lastActiveAt: lastSeenAt } });
  }

  async findUserForPasswordResetById(userId: string) {
    return this.tx.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true } });
  }

  async findUserForPasswordReset(email: string) {
    return this.tx.user.findUnique({ where: { email }, select: { id: true, email: true, displayName: true, status: true } });
  }

  async insertPasswordResetToken(t: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await this.tx.passwordResetToken.create({ data: t });
  }

  async findPasswordResetToken(tokenHash: string) {
    const rows = await this.tx.$queryRaw<{ id: string; user_id: string; expires_at: Date; used_at: Date | null }[]>`
      SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ${tokenHash} FOR UPDATE`;
    const r = rows[0];
    return r ? { id: r.id, userId: r.user_id, expiresAt: r.expires_at, usedAt: r.used_at } : null;
  }

  async markPasswordResetTokenUsed(id: string, at: Date): Promise<void> {
    await this.tx.passwordResetToken.update({ where: { id }, data: { usedAt: at } });
  }

  async setPassword(userId: string, passwordHash: string, at: Date) {
    await this.tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: at } });
    return this.tx.user.update({ where: { id: userId }, data: { passwordHash, version: { increment: 1 } }, select: { email: true, displayName: true } });
  }

  async revokeAllSessions(userId: string, at: Date): Promise<number> {
    return (await this.tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: at } })).count;
  }

  async listActiveSessions(userId: string, now: Date): Promise<SessionSummary[]> {
    return this.tx.session.findMany({
      where: { userId, revokedAt: null, idleExpiresAt: { gt: now }, absoluteExpiresAt: { gt: now } },
      select: { id: true, createdAt: true, lastSeenAt: true, userAgent: true },
      orderBy: { lastSeenAt: "desc" },
    });
  }

  async revokeOwnSession(userId: string, sessionId: string, at: Date): Promise<boolean> {
    return (await this.tx.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: at } })).count === 1;
  }

  async getUserEmail(userId: string): Promise<string | null> {
    return (await this.tx.user.findUnique({ where: { id: userId }, select: { email: true } }))?.email ?? null;
  }

  async getMfaSecret(userId: string) {
    const rows = await this.tx.$queryRaw<{ secret_encrypted: string; confirmed_at: Date | null }[]>`
      SELECT secret_encrypted, confirmed_at FROM mfa_secrets WHERE user_id = ${userId}::uuid FOR UPDATE`;
    const r = rows[0];
    return r ? { secretEncrypted: r.secret_encrypted, confirmedAt: r.confirmed_at } : null;
  }

  async savePendingMfaSecret(userId: string, secretEncrypted: string): Promise<void> {
    await this.tx.mfaSecret.upsert({
      where: { userId },
      create: { userId, secretEncrypted },
      update: { secretEncrypted, confirmedAt: null },
    });
  }

  async confirmMfa(userId: string, at: Date): Promise<void> {
    await this.tx.mfaSecret.update({ where: { userId }, data: { confirmedAt: at } });
  }

  async replaceRecoveryCodes(userId: string, hashes: string[], idFor: () => string): Promise<void> {
    await this.tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await this.tx.mfaRecoveryCode.createMany({ data: hashes.map((codeHash) => ({ id: idFor(), userId, codeHash })) });
  }

  async useRecoveryCode(userId: string, codeHash: string, at: Date): Promise<boolean> {
    return (await this.tx.mfaRecoveryCode.updateMany({ where: { userId, codeHash, usedAt: null }, data: { usedAt: at } })).count === 1;
  }

  async markSessionMfaVerified(sessionId: string): Promise<void> {
    await this.tx.session.update({ where: { id: sessionId }, data: { mfaVerified: true } });
  }

  async updateAccountSettings(userId: string, changes: { displayName?: string; timeZone?: string }) {
    return this.tx.user.update({ where: { id: userId }, data: { ...changes, version: { increment: 1 } }, select: { displayName: true, timeZone: true } });
  }

  async getPublicAccount(userId: string) {
    return this.tx.user.findUnique({ where: { id: userId }, select: { displayName: true, status: true } });
  }

  async getAccountSettings(userId: string) {
    return this.tx.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true, timeZone: true } });
  }

  async emit(events: OutgoingEvent[]): Promise<void> {
    await writeOutbox(this.tx, events);
  }
}

export class PrismaIdentityStore implements IdentityStore {
  constructor(private readonly db: PrismaClient) {}

  transaction<T>(fn: (uow: IdentityUnitOfWork) => Promise<T>): Promise<T> {
    return this.db.$transaction((tx) => fn(new PrismaIdentityUnitOfWork(tx)));
  }
}
