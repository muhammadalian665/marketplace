/** D-66, FR-PRIV-04: after a backup restore, anyone erased since the backup is erased again. */
export interface ReapplyStore {
  /** Users whose hashed id is in the log but whose row is not erased (restored from an older backup). */
  restoredButErased(hashes: readonly string[]): Promise<string[]>;
  /** Queues an immediate erasure request for the account erasure job. */
  queueErasure(userId: string, at: Date): Promise<void>;
  allHashes(): Promise<string[]>;
}

export class ReapplyDeletionLog {
  constructor(private readonly store: ReapplyStore) {}

  /** `externalHashes` is the copy of the log kept outside the database; the in-database rows are added to it. */
  async run(externalHashes: readonly string[], now: Date): Promise<string[]> {
    const hashes = [...new Set([...externalHashes, ...(await this.store.allHashes())])];
    const users = await this.store.restoredButErased(hashes);
    for (const u of users) await this.store.queueErasure(u, now);
    return users;
  }
}
