import type { Prisma, PrismaClient, Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { uuidv7, type Currency } from "@ibm/shared";
import type { DiscoveryQuery, ProjectEvent, ProjectRecord, ProjectsStore, ProjectVersionEntry } from "../application/ports.js";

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
    closedAt: p.status === "CLOSED" ? new Date() : null,
    closeReason: p.closeReason,
    publishedAt: p.publishedAt,
    version: p.version,
  };
}

/**
 * Locks a project row for the rest of the caller's transaction (SELECT ... FOR UPDATE) and reads it.
 * For use cases in other modules that must change a project atomically with their own rows,
 * such as selecting an illustrator (D-80, ADR-017). Exported through the Projects facade.
 */
export async function lockProjectRow(tx: Tx, id: string): Promise<ProjectRecord | null> {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${id}::uuid FOR UPDATE`;
  const r = await tx.project.findUnique({ where: { id }, select });
  return r ? toRecord(r) : null;
}

/** Writes a project inside the caller's transaction if its version is still `expectedVersion`. */
export async function saveProjectRow(tx: Tx, p: ProjectRecord, expectedVersion: number, events: ProjectEvent[]): Promise<boolean> {
  const r = await tx.project.updateMany({ where: { id: p.id, version: expectedVersion }, data: columns(p) });
  if (r.count !== 1) return false;
  await tx.projectStyle.deleteMany({ where: { projectId: p.id, styleId: { notIn: p.styleIds } } });
  await tx.projectStyle.createMany({ data: p.styleIds.map((styleId) => ({ projectId: p.id, styleId })), skipDuplicates: true });
  if (events.length) await writeOutbox(tx, events.map((e) => ({ ...e, aggregateType: "project" })));
  return true;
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

  async listDiscoverable(q: DiscoveryQuery): Promise<ProjectRecord[]> {
    const matching = q.q
      ? (await this.db.$queryRaw<{ id: string }[]>`SELECT id FROM projects WHERE search @@ websearch_to_tsquery('english', ${q.q}) LIMIT 2000`).map((r) => r.id)
      : null;
    const rows = await this.db.project.findMany({
      where: {
        ...(matching ? { id: { in: matching } } : {}),
        ...(q.currency ? { currency: q.currency } : {}),
        ...(q.budgetMaxAtMost !== undefined ? { budgetMinMinor: { lte: q.budgetMaxAtMost } } : {}),
        status: "OPEN",
        visibility: "PUBLIC",
        moderationStatus: "VISIBLE",
        deadline: { gte: new Date(`${q.today}T00:00:00Z`) },
        ...(q.genreId ? { genreId: q.genreId } : {}),
        ...(q.ageGroupId ? { ageGroupId: q.ageGroupId } : {}),
        ...(q.styleId ? { styles: { some: { styleId: q.styleId } } } : {}),
        ...(q.after
          ? { OR: [{ publishedAt: { lt: q.after.publishedAt } }, { publishedAt: q.after.publishedAt, id: { lt: q.after.id } }] }
          : {}),
      },
      select,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: q.limit,
    });
    return rows.map(toRecord);
  }

  async update(p: ProjectRecord, expectedVersion: number, events: ProjectEvent[], version?: ProjectVersionEntry): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      if (!(await saveProjectRow(tx, p, expectedVersion, events))) return false;
      if (version)
        await tx.projectVersion.create({
          data: { id: uuidv7(), projectId: p.id, versionNumber: version.versionNumber, snapshot: version.snapshot as object, changedFields: version.changedFields, isMaterial: version.isMaterial, editedBy: version.editedBy },
        });
      return true;
    });
  }

  async versions(projectId: string) {
    const rows = await this.db.projectVersion.findMany({ where: { projectId }, orderBy: { versionNumber: "desc" }, take: 100 });
    return rows.map((r) => ({ versionNumber: r.versionNumber, changedFields: r.changedFields, isMaterial: r.isMaterial, editedBy: r.editedBy, snapshot: r.snapshot as Record<string, unknown>, createdAt: r.createdAt }));
  }
}
