import { ValidationError } from "@ibm/shared";

export type ReferenceKind = "styles" | "genres" | "ageGroups";

export interface ReferenceItem {
  id: string;
  slug: string;
  name: string;
}

export interface ReferenceDataReader {
  listActive(kind: ReferenceKind): Promise<ReferenceItem[]>;
}

const TTL_MS = 60_000;

/**
 * Reference data for forms and filters (FR-ADMIN-02). Cached in process for a minute
 * (SAD section 20); other modules validate IDs through this facade.
 */
export class ReferenceData {
  private cache = new Map<ReferenceKind, { at: number; items: ReferenceItem[] }>();

  constructor(private readonly reader: ReferenceDataReader, private readonly now: () => number = Date.now) {}

  async list(kind: ReferenceKind): Promise<ReferenceItem[]> {
    const hit = this.cache.get(kind);
    if (hit && this.now() - hit.at < TTL_MS) return hit.items;
    const items = await this.reader.listActive(kind);
    this.cache.set(kind, { at: this.now(), items });
    return items;
  }

  /** Throws a 422 naming the field if any ID is unknown or inactive. */
  async assertActive(kind: ReferenceKind, ids: readonly string[], field: string = kind): Promise<void> {
    const known = new Set((await this.list(kind)).map((i) => i.id));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length > 0) throw new ValidationError([{ field, message: `Unknown ${kind}: ${unknown.join(", ")}` }]);
  }

  invalidate(): void {
    this.cache.clear();
  }
}
