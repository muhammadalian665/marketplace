import type { Prisma, PrismaClient } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import type { Currency } from "@ibm/shared";
import type { ProjectEvent, ProjectRecord, ProjectsStore } from "../application/ports.js";

const select = {
  id: true, authorId: true, title: true, publicSummary: true, brief: true, ageGroupId: true, genreId: true,
  pageCount: true, budgetMinMinor: true, budgetMaxMinor: true, currency: true, deadline: true, status: true,
  visibility: true, moderationStatus: true, closeReason: true, publishedAt: true, version: true, createdAt: true,
  updatedAt: true, styles: { select: { styleId: true }, orderBy: { styleId: "asc" } },
} satisfies Prisma.ProjectSelect;

type Row = Prisma.ProjectGetPayload<{ select: typeof select }>;

function toRecord(r: Row): ProjectRecord {
  const currency = r.currency as Currency;
  return {
    id: r.id,
    authorId: r.authorId,
    title: r.title,
    publicSummary: r.publicSummary,
    brief: r.brief,
    ageGroupId: r.ageGroupId,
    genreId: r.genreId,
    styleIds: r.styles.map((s) => s.styleId),
    pageCount: r.pageCount,
    budgetMin: { amountMinor: r.budgetMinMinor, currency },
    budgetMax: { amountMinor: r.budgetMaxMinor, currency },
    deadline: r.deadline.toISOString().slice(0, 10),
    visibility: r.visibility,
    status: r.status,
    moderationStatus: r.moderationStatus,
    closeReason: r.closeReason,
    publishedAt: r.publishedAt,
    version: r.version,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function columns(p: ProjectRecord) {
  return {
    title: p.title,
    publicSummary: p.publicSummary,
    brief: p.brief,
    ageGroupId: p.ageGroupId,
    genreId: p.genreId,
    pageCount: p.pageCount,
    budgetMinMinor: p.budgetMin.amountMinor,
    budgetMaxMinor: p.budgetMax.amountMinor,
    currency: p.budgetMin.currency,
    deadline: new Date(`${p.deadline}T00:00:00Z`),
    status: p.status,
    visibility: p.visibility,
    moderationStatus: p.moderationStatus,
    closeReason: p.closeReason,
    publishedAt: p.publishedAt,
    version: p.version,
  };
}

export class PrismaProjectsStore implements ProjectsStore {
  constructor(private readonly db: PrismaClient) {}

  async insert(p: ProjectRecord): Promise<void> {
    await this.db.project.create({
      data: { id: p.id, authorId: p.authorId, ...columns(p), styles: { create: p.styleIds.map((styleId) => ({ styleId })) } },
    });
  }

  async get(id: string): Promise<ProjectRecord | null> {
    const r = await this.db.project.findUnique({ where: { id }, select });
    return r ? toRecord(r) : null;
  }

  async listByAuthor(authorId: string): Promise<ProjectRecord[]> {
    const rows = await this.db.project.findMany({ where: { authorId }, select, orderBy: { updatedAt: "desc" } });
    return rows.map(toRecord);
  }

  async update(p: ProjectRecord, expectedVersion: number, events: ProjectEvent[]): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await tx.project.updateMany({ where: { id: p.id, version: expectedVersion }, data: columns(p) });
      if (r.count !== 1) return false;
      await tx.projectStyle.deleteMany({ where: { projectId: p.id, styleId: { notIn: p.styleIds } } });
      await tx.projectStyle.createMany({ data: p.styleIds.map((styleId) => ({ projectId: p.id, styleId })), skipDuplicates: true });
      if (events.length) await writeOutbox(tx, events.map((e) => ({ ...e, aggregateType: "project" })));
      return true;
    });
  }
}
