import { NotFoundError, type Clock } from "@ibm/shared";
import { IllustratorProfile, type IllustratorProfileState } from "../domain/illustrator-profile.js";

export interface PendingReview {
  userId: string;
  displayName: string;
  bio: string | null;
  submittedAt: Date;
  approvedImages: number;
}

export interface ReviewQueueStore {
  listPending(limit: number): Promise<PendingReview[]>;
  /** Saves the decided profile with an audit entry and an IllustratorReviewed event, in one transaction. */
  decide(
    before: IllustratorProfileState,
    after: IllustratorProfileState,
    adminId: string,
    at: Date,
  ): Promise<void>;
  load(userId: string): Promise<IllustratorProfileState | null>;
}

/** FR-MOD-01: oldest first, with how long each illustrator has waited; approve or reject with a reason (D-08). */
export class ReviewQueue {
  constructor(private readonly store: ReviewQueueStore, private readonly clock: Clock) {}

  async list(): Promise<(PendingReview & { waitingHours: number })[]> {
    const now = this.clock.now().getTime();
    return (await this.store.listPending(100)).map((p) => ({ ...p, waitingHours: Math.floor((now - p.submittedAt.getTime()) / 3_600_000) }));
  }

  async decide(adminId: string, userId: string, decision: "APPROVE" | "REJECT", reason: string | null): Promise<IllustratorProfileState> {
    const before = await this.store.load(userId);
    if (!before) throw new NotFoundError("Illustrator profile");
    const p = IllustratorProfile.restore(before);
    if (decision === "APPROVE") p.approve();
    else p.reject(reason ?? "");
    await this.store.decide(before, p.state, adminId, this.clock.now());
    return p.state;
  }
}
