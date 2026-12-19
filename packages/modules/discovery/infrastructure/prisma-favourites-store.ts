import type { PrismaClient } from "@ibm/db";
import type { FavouriteItem, FavouriteTarget, FavouritesStore } from "../application/favourites.js";

export class PrismaFavouritesStore implements FavouritesStore {
  constructor(private readonly db: PrismaClient) {}

  async list(userId: string, type: FavouriteTarget): Promise<FavouriteItem[]> {
    const rows = await this.db.favourite.findMany({ where: { userId, targetType: type }, orderBy: { createdAt: "desc" }, take: 200 });
    const ids = rows.map((r) => r.targetId);
    const labels = new Map<string, string>(
      type === "ILLUSTRATOR"
        ? (await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName])
        : (await this.db.project.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((p) => [p.id, p.title]),
    );
    return rows.filter((r) => labels.has(r.targetId)).map((r) => ({ targetType: type, targetId: r.targetId, label: labels.get(r.targetId)!, createdAt: r.createdAt }));
  }

  async targetExists(type: FavouriteTarget, id: string): Promise<boolean> {
    if (type === "ILLUSTRATOR")
      return (await this.db.illustratorProfile.count({ where: { userId: id, reviewStatus: "APPROVED", user: { status: "ACTIVE" } } })) > 0;
    return (await this.db.project.count({ where: { id, status: { not: "DRAFT" }, visibility: "PUBLIC" } })) > 0;
  }

  async add(id: string, userId: string, type: FavouriteTarget, targetId: string): Promise<void> {
    await this.db.favourite.upsert({
      where: { userId_targetType_targetId: { userId, targetType: type, targetId } },
      create: { id, userId, targetType: type, targetId },
      update: {},
    });
  }

  async remove(userId: string, type: FavouriteTarget, targetId: string): Promise<void> {
    await this.db.favourite.deleteMany({ where: { userId, targetType: type, targetId } });
  }
}
