import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { writeAudit } from "@ibm/platform";
import type { AdminToolsStore, AdminUserRow, ReferenceKind } from "../application/admin-tools.js";

/** The three reference tables share one shape; pick the delegate by kind. */
function table(db: Tx | PrismaClient, kind: ReferenceKind) {
  return (kind === "styles" ? db.style : kind === "genres" ? db.genre : db.ageGroup) as unknown as Prisma.StyleDelegate;
}

export class PrismaAdminTools implements AdminToolsStore {
  constructor(private readonly db: PrismaClient) {}

  async searchUsers(q: string | null, role: string | null, limit: number): Promise<AdminUserRow[]> {
    const rows = await this.db.user.findMany({
      where: {
        ...(role ? { role: role as "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR" } : {}),
        ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }] } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, email: true, displayName: true, role: true, status: true, createdAt: true, illustratorProfile: { select: { reviewStatus: true } } },
    });
    return rows.map(({ illustratorProfile, ...u }) => ({ ...u, reviewStatus: illustratorProfile?.reviewStatus ?? null }));
  }

  listReference(kind: ReferenceKind) {
    return table(this.db, kind).findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, slug: true, name: true, active: true, sortOrder: true } });
  }

  async addReference(kind: ReferenceKind, item: { id: string; slug: string; name: string; sortOrder: number }, adminId: string): Promise<boolean> {
    try {
      await this.db.$transaction(async (tx) => {
        await table(tx, kind).create({ data: item });
        await writeAudit(tx, { actorId: adminId, actorRole: "ADMINISTRATOR", action: "reference.add", targetType: kind, targetId: item.id, after: item });
      });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  }

  async updateReference(kind: ReferenceKind, id: string, change: { name?: string; active?: boolean; sortOrder?: number }, adminId: string): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const r = await table(tx, kind).updateMany({ where: { id }, data: change });
      if (r.count !== 1) return false;
      await writeAudit(tx, { actorId: adminId, actorRole: "ADMINISTRATOR", action: "reference.update", targetType: kind, targetId: id, after: change });
      return true;
    });
  }
}
