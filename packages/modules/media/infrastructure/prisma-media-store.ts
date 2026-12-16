import type { PrismaClient, Tx } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { RuleViolationError } from "@ibm/shared";
import type { ImageType, MediaAssetState, MediaPurpose } from "../domain/media-asset.js";
import type { MediaEvent, MediaStore, ProcessingRecord, StoredMediaAsset } from "../application/ports.js";
import type { CatalogRow, CatalogStore } from "../application/media-catalog.js";
import { uuidv7 } from "@ibm/shared";

export class PrismaMediaStore implements MediaStore, CatalogStore {
  constructor(private readonly db: PrismaClient | Tx) {}

  transaction<T>(fn: (store: MediaStore) => Promise<T>): Promise<T> {
    if (!("$transaction" in this.db)) return fn(this);
    return (this.db as PrismaClient).$transaction((tx) => fn(new PrismaMediaStore(tx)));
  }

  async insert(a: StoredMediaAsset): Promise<void> {
    await this.db.mediaAsset.create({
      data: { id: a.id, ownerId: a.ownerId, purpose: a.purpose, status: a.status, quarantineKey: a.quarantineKey, declaredBytes: a.declaredBytes, version: a.version },
    });
  }

  async find(id: string): Promise<StoredMediaAsset | null> {
    await this.db.$queryRaw`SELECT 1 FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
    const m = await this.db.mediaAsset.findUnique({ where: { id } });
    if (!m) return null;
    return {
      id: m.id, ownerId: m.ownerId, purpose: m.purpose, status: m.status, declaredBytes: m.declaredBytes,
      contentType: m.contentType as ImageType | null, width: m.width, height: m.height, version: m.version, quarantineKey: m.quarantineKey,
    };
  }

  async save(a: MediaAssetState, expectedVersion: number): Promise<void> {
    const r = await this.db.mediaAsset.updateMany({
      where: { id: a.id, version: expectedVersion },
      data: { status: a.status, contentType: a.contentType, width: a.width, height: a.height, version: a.version, deletedAt: a.status === "DELETED" ? new Date() : undefined },
    });
    if (r.count !== 1) throw new RuleViolationError("stale", "The image changed while processing. Try again.");
  }

  async countLive(ownerId: string, purpose: MediaPurpose): Promise<number> {
    return this.db.mediaAsset.count({ where: { ownerId, purpose, status: { notIn: ["REJECTED", "DELETED"] } } });
  }

  async saveProcessing(id: string, r: ProcessingRecord): Promise<void> {
    await this.db.mediaAsset.update({
      where: { id },
      data: { originalKey: r.originalKey, screeningLabels: r.screeningLabels ?? undefined, screenedAt: r.screenedAt },
    });
    if (r.variants.length)
      await this.db.mediaVariant.createMany({ data: r.variants.map((v) => ({ id: uuidv7(), mediaAssetId: id, ...v })) });
  }

  async findMany(ids: readonly string[]): Promise<CatalogRow[]> {
    const rows = await this.db.mediaAsset.findMany({ where: { id: { in: [...ids] } }, include: { variants: { select: { kind: true, storageKey: true } } } });
    return rows.map((m) => ({
      id: m.id, ownerId: m.ownerId, purpose: m.purpose, status: m.status, declaredBytes: m.declaredBytes, width: m.width, height: m.height,
      version: m.version, variants: m.variants, originalKey: m.originalKey, quarantineKey: m.quarantineKey,
    }));
  }

  async markDeleted(id: string, expectedVersion: number): Promise<boolean> {
    return (await this.db.mediaAsset.updateMany({ where: { id, version: expectedVersion }, data: { status: "DELETED", deletedAt: new Date(), version: { increment: 1 } } })).count === 1;
  }

  async emit(events: MediaEvent[]): Promise<void> {
    await writeOutbox(this.db as Tx, events.map((e) => ({ ...e, aggregateType: "media" })));
  }
}
