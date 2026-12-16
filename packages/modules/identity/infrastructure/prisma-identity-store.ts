import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { EmailTakenError } from "../application/errors.js";
import type { IdentityStore, IdentityUnitOfWork, NewSessionRecord, NewUserRecord, OutgoingEvent, SignInUser } from "../application/ports.js";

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
    return this.tx.user.findUnique({ where: { email }, select: { id: true, passwordHash: true, role: true, status: true } });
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
