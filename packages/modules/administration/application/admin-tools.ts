import { NotFoundError, RuleViolationError, uuidv7 } from "@ibm/shared";

export type ReferenceKind = "styles" | "genres" | "age-groups";

export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  role: string;
  status: string;
  reviewStatus: string | null;
  createdAt: Date;
}

export interface AdminToolsStore {
  searchUsers(q: string | null, role: string | null, limit: number): Promise<AdminUserRow[]>;
  listReference(kind: ReferenceKind): Promise<{ id: string; slug: string; name: string; active: boolean; sortOrder: number }[]>;
  /** False when the slug is taken. */
  addReference(kind: ReferenceKind, item: { id: string; slug: string; name: string; sortOrder: number }, adminId: string): Promise<boolean>;
  updateReference(kind: ReferenceKind, id: string, change: { name?: string; active?: boolean; sortOrder?: number }, adminId: string): Promise<boolean>;
}

const slugify = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);

/** FR-ADMIN-02 (reference data, retired rather than deleted) and FR-ADMIN-03 (user search). */
export class AdminTools {
  /** onReferenceChange clears cached public reference lists. */
  constructor(private readonly store: AdminToolsStore, private readonly onReferenceChange: () => void = () => {}) {}

  searchUsers(q: string | null, role: string | null): Promise<AdminUserRow[]> {
    return this.store.searchUsers(q?.trim() || null, role, 50);
  }

  listReference(kind: ReferenceKind) {
    return this.store.listReference(kind);
  }

  async addReference(adminId: string, kind: ReferenceKind, name: string, sortOrder = 0): Promise<{ id: string; slug: string }> {
    const slug = slugify(name);
    if (!slug) throw new RuleViolationError("FR-ADMIN-02", "Give the item a name.");
    const id = uuidv7();
    if (!(await this.store.addReference(kind, { id, slug, name: name.trim(), sortOrder }, adminId)))
      throw new RuleViolationError("FR-ADMIN-02", "An item with this name already exists.");
    this.onReferenceChange();
    return { id, slug };
  }

  async updateReference(adminId: string, kind: ReferenceKind, id: string, change: { name?: string; active?: boolean; sortOrder?: number }): Promise<void> {
    if (!(await this.store.updateReference(kind, id, change, adminId))) throw new NotFoundError("Reference item");
    this.onReferenceChange();
  }
}
