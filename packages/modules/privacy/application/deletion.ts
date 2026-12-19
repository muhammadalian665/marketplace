import { NotFoundError, RuleViolationError, uuidv7, type Clock } from "@ibm/shared";

/** D-62: a voluntary deletion can be cancelled for 30 days; an erasure request runs at once. */
export const RECOVERY_DAYS = 30;

export interface DeletionRequestRecord {
  id: string;
  userId: string;
  isErasureRequest: boolean;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "CANCELLED" | "FAILED";
  scheduledFor: Date;
}

export interface DeletionStore {
  pending(userId: string): Promise<DeletionRequestRecord | null>;
  /** Writes the request, sets the account PENDING_DELETION and signs it out everywhere, in one transaction. */
  schedule(r: DeletionRequestRecord): Promise<void>;
  /** Cancels the request and reactivates the account. */
  cancel(requestId: string, userId: string): Promise<void>;
}

/** FR-PRIV-02: request or cancel account deletion (UC-13). */
export class AccountDeletion {
  constructor(private readonly store: DeletionStore, private readonly clock: Clock) {}

  async request(userId: string, erasure: boolean): Promise<{ id: string; scheduledFor: Date; isErasureRequest: boolean }> {
    if (await this.store.pending(userId)) throw new RuleViolationError("D-62", "Your account is already scheduled for deletion.");
    const now = this.clock.now();
    const scheduledFor = erasure ? now : new Date(now.getTime() + RECOVERY_DAYS * 86_400_000);
    const r: DeletionRequestRecord = { id: uuidv7(), userId, isErasureRequest: erasure, status: "PENDING", scheduledFor };
    await this.store.schedule(r);
    return { id: r.id, scheduledFor, isErasureRequest: erasure };
  }

  async cancel(userId: string): Promise<void> {
    const r = await this.store.pending(userId);
    if (!r) throw new NotFoundError("Deletion request");
    if (r.isErasureRequest) throw new RuleViolationError("D-89", "An erasure request cannot be cancelled.");
    await this.store.cancel(r.id, userId);
  }

  async status(userId: string): Promise<{ scheduledFor: Date; isErasureRequest: boolean } | null> {
    const r = await this.store.pending(userId);
    return r ? { scheduledFor: r.scheduledFor, isErasureRequest: r.isErasureRequest } : null;
  }

  /** Sign-in rule (D-89): an erasure request blocks sign-in; a voluntary deletion does not. */
  async isErasureRequest(userId: string): Promise<boolean> {
    return (await this.store.pending(userId))?.isErasureRequest ?? false;
  }
}
