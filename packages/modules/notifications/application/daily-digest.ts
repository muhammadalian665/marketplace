import { MATRIX } from "../domain/matrix.js";
import type { EmailJob } from "./ports.js";

export interface DigestStore {
  /** In-app notifications of digest-timed events since `since`, grouped by recipient. */
  digestItems(types: string[], since: Date): Promise<{ userId: string; titles: string[] }[]>;
}

/** Events the matrix sends by daily digest rather than immediately (SDD 10.2). */
export const DIGEST_TYPES = Object.entries(MATRIX).filter(([, r]) => r.email === "DIGEST").map(([t]) => t);

/** Daily digest (FR-NOTIF-01, D-40 digests category): one email per user per day, idempotent by date. */
export class DailyDigest {
  constructor(private readonly store: DigestStore, private readonly webUrl: string) {}

  async jobs(now: Date): Promise<EmailJob[]> {
    const day = now.toISOString().slice(0, 10);
    const groups = await this.store.digestItems(DIGEST_TYPES, new Date(now.getTime() - 86_400_000));
    return groups.map((g) => ({
      key: `digest:${g.userId}:${day}`,
      userId: g.userId,
      template: "DailyDigest",
      category: "digests",
      subject: g.titles.length === 1 ? g.titles[0]! : `${g.titles.length} updates from the marketplace`,
      text: `${g.titles.map((t) => `- ${t}`).join("\n")}\n\nSee everything: ${this.webUrl}/notifications`,
    }));
  }
}
