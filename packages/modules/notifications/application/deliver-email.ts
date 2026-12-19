import type { Clock } from "@ibm/shared";
import { mayEmail } from "../domain/matrix.js";
import type { EmailJob, EmailSender, NotificationStore } from "./ports.js";

/** send-email job (SDD 10.1): suppression rules, preferences, one send per key (FR-NOTIF-01, 03). */
export class DeliverEmail {
  constructor(private readonly store: NotificationStore, private readonly sender: EmailSender, private readonly clock: Clock) {}

  async run(job: EmailJob): Promise<"SENT" | "SUPPRESSED" | "DUPLICATE"> {
    if (!(await this.store.claimDelivery(job))) return "DUPLICATE";
    const r = await this.store.recipient(job.userId);
    const prefs = await this.store.preferences(job.userId);
    const optedOut = job.category !== null && prefs[job.category] === false;
    if (!r || !mayEmail(r.status) || optedOut) {
      await this.store.finishDelivery(job.key, { status: "SUPPRESSED", at: this.clock.now() });
      return "SUPPRESSED";
    }
    try {
      const providerMessageId = await this.sender.send({ to: r.email, subject: job.subject, text: `Hello ${r.displayName},\n\n${job.text}`, idempotencyKey: job.key });
      await this.store.finishDelivery(job.key, { status: "SENT", providerMessageId, at: this.clock.now() });
      return "SENT";
    } catch (e) {
      await this.store.finishDelivery(job.key, { status: "FAILED", error: e instanceof Error ? e.message : String(e), at: this.clock.now() });
      throw e;
    }
  }
}
