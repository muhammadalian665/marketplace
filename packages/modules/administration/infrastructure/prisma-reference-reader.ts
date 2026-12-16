import type { PrismaClient } from "@ibm/db";
import type { ReferenceDataReader, ReferenceItem, ReferenceKind } from "../application/reference-data.js";

export class PrismaReferenceReader implements ReferenceDataReader {
  constructor(private readonly db: PrismaClient) {}

  listActive(kind: ReferenceKind): Promise<ReferenceItem[]> {
    const args = { where: { active: true }, orderBy: [{ sortOrder: "asc" as const }, { name: "asc" as const }], select: { id: true, slug: true, name: true } };
    if (kind === "styles") return this.db.style.findMany(args);
    if (kind === "genres") return this.db.genre.findMany(args);
    return this.db.ageGroup.findMany(args);
  }
}
