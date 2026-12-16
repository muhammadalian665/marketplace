import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { EmailTakenError } from "../application/errors.js";
import type { IdentityStore, IdentityUnitOfWork, NewUserRecord, OutgoingEvent } from "../application/ports.js";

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
