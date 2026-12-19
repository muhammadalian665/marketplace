import { NotFoundError, RuleViolationError, uuidv7, type Clock } from "@ibm/shared";

/** D-64: the download link works for 7 days after the export is ready. */
export const EXPORT_DAYS = 7;

export interface ExportRecord {
  id: string;
  userId: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "CANCELLED" | "FAILED";
  storageKey: string | null;
  readyAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface ExportStore {
  create(id: string, userId: string): Promise<void>;
  get(id: string): Promise<ExportRecord | null>;
  openFor(userId: string): Promise<ExportRecord | null>;
  claimPending(limit: number): Promise<ExportRecord[]>;
  /** Everything the user gave or created, as plain data (FR-PRIV-01). */
  collect(userId: string): Promise<{ data: Record<string, unknown>; originals: { name: string; key: string }[] }>;
  complete(id: string, storageKey: string, readyAt: Date, expiresAt: Date): Promise<void>;
  fail(id: string): Promise<void>;
}

export interface ExportFiles {
  putJson(key: string, body: Buffer): Promise<void>;
  link(bucket: "exports" | "originals", key: string, downloadName: string): Promise<string>;
}

/** FR-PRIV-01: JSON plus original files through an authenticated, 7-day download (UC-13). */
export class DataExports {
  constructor(private readonly store: ExportStore, private readonly files: ExportFiles, private readonly clock: Clock) {}

  async request(userId: string): Promise<{ id: string }> {
    if (await this.store.openFor(userId)) throw new RuleViolationError("FR-PRIV-01", "An export is already being prepared.");
    const id = uuidv7();
    await this.store.create(id, userId);
    return { id };
  }

  /** Links are made fresh for each authenticated request and stop after the 7 days. */
  async get(userId: string, id: string): Promise<{ id: string; status: string; expiresAt: Date | null; download: { json: string; files: { name: string; url: string }[] } | null }> {
    const r = await this.store.get(id);
    if (!r || r.userId !== userId) throw new NotFoundError("Export");
    const live = r.status === "COMPLETED" && r.storageKey && r.expiresAt && r.expiresAt > this.clock.now();
    if (!live) return { id, status: r.status === "COMPLETED" ? "EXPIRED" : r.status, expiresAt: r.expiresAt, download: null };
    const { originals } = await this.store.collect(userId);
    return {
      id, status: "READY", expiresAt: r.expiresAt,
      download: {
        json: await this.files.link("exports", r.storageKey!, "my-data.json"),
        files: await Promise.all(originals.map(async (o) => ({ name: o.name, url: await this.files.link("originals", o.key, o.name) }))),
      },
    };
  }

  /** data-export job (SDD 10.1). */
  async process(): Promise<number> {
    let n = 0;
    for (const r of await this.store.claimPending(10)) {
      try {
        const { data, originals } = await this.store.collect(r.userId);
        const key = `${r.userId}/${r.id}.json`;
        const now = this.clock.now();
        await this.files.putJson(key, Buffer.from(JSON.stringify({ exportedAt: now.toISOString(), ...data, originalFiles: originals.map((o) => o.name) }, null, 2)));
        await this.store.complete(r.id, key, now, new Date(now.getTime() + EXPORT_DAYS * 86_400_000));
        n++;
      } catch (e) {
        await this.store.fail(r.id);
        throw e;
      }
    }
    return n;
  }
}
