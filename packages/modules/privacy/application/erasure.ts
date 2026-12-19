import type { Clock } from "@ibm/shared";

export interface DueErasure {
  requestId: string;
  userId: string;
}

export interface ActiveCandidacy {
  id: string;
  status: "AWAITING_RESPONSE" | "CONSIDERING" | "SELECTED";
  pendingInvitationId: string | null;
}

export interface ErasureStore {
  due(now: Date, limit: number): Promise<DueErasure[]>;
  /** Claims a request (PENDING to PROCESSING); false if another run took it. */
  claim(requestId: string): Promise<boolean>;
  role(userId: string): Promise<"AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR" | null>;
  openProjects(authorId: string): Promise<string[]>;
  activeCandidacies(illustratorId: string): Promise<ActiveCandidacy[]>;
  /** Object keys of the user's media, deleted from storage after erasure. */
  mediaKeys(userId: string): Promise<{ bucket: "originals" | "public-media" | "attachments" | "quarantine"; key: string }[]>;
  /**
   * Overwrites personal fields, marks media deleted, removes sessions and preferences, writes the
   * deletion log (hashed id, D-66) and completes the request, in one transaction.
   */
  erase(requestId: string, userId: string, at: Date): Promise<void>;
  fail(requestId: string): Promise<void>;
}

/** The candidacy outcomes that account deletion reuses (D-67, register line on existing events). */
export interface DeletionEffects {
  closeProject(authorId: string, projectId: string): Promise<void>;
  stepBack(illustratorId: string, candidacyId: string): Promise<void>;
  withdraw(illustratorId: string, candidacyId: string): Promise<void>;
  decline(illustratorId: string, invitationId: string): Promise<void>;
}

export interface ObjectRemover {
  delete(bucket: string, key: string): Promise<void>;
  /** D-66: a copy of the deletion log outside the database, re-applied after a restore. */
  mirrorDeletionLog?(userId: string): Promise<void>;
}

/**
 * account-erasure job (SDD 10.1, FR-PRIV-02, AC-FR-PRIV-02-01): when a deletion is due, an author's
 * projects close, an illustrator steps back, withdraws or declines, then personal data is erased.
 * Message text is kept and shown as "Deleted user" (D-63); metric totals are unchanged.
 */
export class AccountErasure {
  constructor(
    private readonly store: ErasureStore,
    private readonly effects: DeletionEffects,
    private readonly objects: ObjectRemover,
    private readonly clock: Clock,
  ) {}

  async run(): Promise<number> {
    let done = 0;
    for (const d of await this.store.due(this.clock.now(), 50)) {
      if (!(await this.store.claim(d.requestId))) continue;
      try {
        await this.eraseOne(d);
        done++;
      } catch (e) {
        await this.store.fail(d.requestId);
        throw e;
      }
    }
    return done;
  }

  private async eraseOne(d: DueErasure): Promise<void> {
    const role = await this.store.role(d.userId);
    if (role === "AUTHOR") for (const p of await this.store.openProjects(d.userId)) await this.effects.closeProject(d.userId, p);
    if (role === "ILLUSTRATOR") {
      for (const c of await this.store.activeCandidacies(d.userId)) {
        if (c.status === "SELECTED") await this.effects.stepBack(d.userId, c.id);
        else if (c.status === "CONSIDERING") await this.effects.withdraw(d.userId, c.id);
        else if (c.pendingInvitationId) await this.effects.decline(d.userId, c.pendingInvitationId);
      }
    }
    const keys = await this.store.mediaKeys(d.userId);
    await this.store.erase(d.requestId, d.userId, this.clock.now());
    await this.objects.mirrorDeletionLog?.(d.userId);
    for (const k of keys) await this.objects.delete(k.bucket, k.key).catch(() => undefined);
  }
}
