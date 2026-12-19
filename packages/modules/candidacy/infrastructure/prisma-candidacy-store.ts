import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { uuidv7 } from "@ibm/shared";
import type { CandidacyState, CandidacyStatus, CandidacyTransition } from "../domain/candidacy.js";
import type { CandidacyEvent, CandidacyRecord, CandidacyStore } from "../application/ports.js";

/** One conversation per (project, illustrator), opened with the candidacy in the same transaction (D-19, D-57, FR-MSG-01). */
async function openConversation(tx: Tx, s: CandidacyState): Promise<string> {
  const project = await tx.project.findUniqueOrThrow({ where: { id: s.projectId }, select: { authorId: true } });
  const id = uuidv7();
  await tx.conversation.create({
    data: { id, candidacyId: s.id, projectId: s.projectId, authorId: project.authorId, illustratorId: s.illustratorId },
  });
  return id;
}

export const candidacySelect = {
  id: true, projectId: true, illustratorId: true, status: true, source: true, closedFromStatus: true, version: true,
  createdAt: true, updatedAt: true,
  application: { select: { message: true } },
  invitations: { select: { id: true, status: true, sentAt: true, expiresAt: true, respondedAt: true }, orderBy: { sentAt: "asc" } },
} satisfies Prisma.CandidacySelect;
const select = candidacySelect;

type Row = Prisma.CandidacyGetPayload<{ select: typeof select }>;

export function toCandidacyRecord(r: Row): CandidacyRecord {
  return {
    state: {
      id: r.id,
      projectId: r.projectId,
      illustratorId: r.illustratorId,
      status: r.status,
      source: r.source,
      closedFromStatus: r.closedFromStatus,
      invitations: r.invitations.map((i) => ({ ...i })),
      version: r.version,
    },
    message: r.application?.message ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export async function writeCandidacyHistory(tx: Tx, candidacyId: string, transitions: CandidacyTransition[], actorUserId: string, events: CandidacyEvent[]): Promise<void> {
  for (const t of transitions) {
    await tx.candidacyTransition.create({
      data: {
        id: uuidv7(t.at.getTime()), candidacyId, fromStatus: t.from, toStatus: t.to, event: t.event, actor: t.actor,
        // System and moderation transitions have no acting user of their own.
        actorUserId: t.actor === "AUTHOR" || t.actor === "ILLUSTRATOR" ? actorUserId : null, occurredAt: t.at,
      },
    });
  }
  if (events.length) await writeOutbox(tx, events.map((e) => ({ ...e, aggregateType: "candidacy" })));
}

/** Writes every invitation of the candidacy: new ones (a first invitation or a re-invite) and changed ones. */
export async function saveInvitations(tx: Tx, s: CandidacyState): Promise<void> {
  for (const i of s.invitations) {
    await tx.invitation.upsert({
      where: { id: i.id },
      create: { id: i.id, candidacyId: s.id, status: i.status, sentAt: i.sentAt, expiresAt: i.expiresAt, respondedAt: i.respondedAt },
      update: { status: i.status, respondedAt: i.respondedAt },
    });
  }
}

export class PrismaCandidacyStore implements CandidacyStore {
  constructor(private readonly db: PrismaClient) {}

  async get(id: string): Promise<CandidacyRecord | null> {
    const r = await this.db.candidacy.findUnique({ where: { id }, select });
    return r ? toCandidacyRecord(r) : null;
  }

  async findForPair(projectId: string, illustratorId: string): Promise<CandidacyRecord | null> {
    const r = await this.db.candidacy.findUnique({ where: { projectId_illustratorId: { projectId, illustratorId } }, select });
    return r ? toCandidacyRecord(r) : null;
  }

  async listByProject(projectId: string): Promise<CandidacyRecord[]> {
    return (await this.db.candidacy.findMany({ where: { projectId }, select, orderBy: { createdAt: "desc" } })).map(toCandidacyRecord);
  }

  async listByIllustrator(illustratorId: string, status?: CandidacyStatus): Promise<CandidacyRecord[]> {
    return (await this.db.candidacy.findMany({ where: { illustratorId, ...(status ? { status } : {}) }, select, orderBy: { updatedAt: "desc" } })).map(toCandidacyRecord);
  }

  async insertApplication(s: CandidacyState, message: string | null, transitions: CandidacyTransition[], actorUserId: string, events: CandidacyEvent[]): Promise<boolean> {
    try {
      await this.db.$transaction(async (tx) => {
        await tx.candidacy.create({
          data: { id: s.id, projectId: s.projectId, illustratorId: s.illustratorId, status: s.status, source: s.source, closedFromStatus: s.closedFromStatus, version: s.version },
        });
        await tx.application.create({ data: { id: uuidv7(), candidacyId: s.id, message } });
        await openConversation(tx, s);
        await writeCandidacyHistory(tx, s.id, transitions, actorUserId, events);
      });
      return true;
    } catch (e) {
      // The unique (project, illustrator) pair lost a race with a concurrent application (D-59).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  }

  async save(s: CandidacyState, expectedVersion: number, transitions: CandidacyTransition[], actorUserId: string, events: CandidacyEvent[]): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await tx.candidacy.updateMany({
        where: { id: s.id, version: expectedVersion },
        data: { status: s.status, closedFromStatus: s.closedFromStatus, version: s.version },
      });
      if (r.count !== 1) return false;
      await saveInvitations(tx, s);
      await writeCandidacyHistory(tx, s.id, transitions, actorUserId, events);
      return true;
    });
  }

  async isBlocked(illustratorId: string, authorId: string): Promise<boolean> {
    return (await this.db.block.count({ where: { blockerId: illustratorId, blockedId: authorId } })) > 0;
  }

  async findByInvitation(invitationId: string): Promise<CandidacyRecord | null> {
    const r = await this.db.candidacy.findFirst({ where: { invitations: { some: { id: invitationId } } }, select });
    return r ? toCandidacyRecord(r) : null;
  }

  async listWithDueInvitations(now: Date, limit: number): Promise<CandidacyRecord[]> {
    const rows = await this.db.candidacy.findMany({
      where: { status: "AWAITING_RESPONSE", invitations: { some: { status: "PENDING", expiresAt: { lte: now } } } },
      select,
      orderBy: { updatedAt: "asc" },
      take: limit,
    });
    return rows.map(toCandidacyRecord);
  }

  async insertInvitation(s: CandidacyState, transitions: CandidacyTransition[], actorUserId: string, openingMessage: string | null, events: CandidacyEvent[]): Promise<boolean> {
    try {
      await this.db.$transaction(async (tx) => {
        await tx.candidacy.create({
          data: { id: s.id, projectId: s.projectId, illustratorId: s.illustratorId, status: s.status, source: s.source, closedFromStatus: s.closedFromStatus, version: s.version },
        });
        await saveInvitations(tx, s);
        const conversationId = await openConversation(tx, s);
        if (openingMessage) {
          const at = new Date();
          const id = uuidv7(at.getTime());
          await tx.message.create({ data: { id, conversationId, senderId: actorUserId, body: openingMessage, idempotencyKey: uuidv7(), createdAt: at } });
          // The author has spoken; the next author message waits for the invitee (D-20).
          await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: at, authorMayFollowUp: false } });
          await tx.$executeRaw`SELECT pg_notify('conversation_events', ${`${conversationId}:${id}`})`;
        }
        await writeCandidacyHistory(tx, s.id, transitions, actorUserId, events);
      });
      return true;
    } catch (e) {
      // The unique (project, illustrator) pair already has a candidacy (D-59).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  }
}
