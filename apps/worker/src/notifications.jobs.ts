import { Logger } from "@nestjs/common";
import type PgBoss from "pg-boss";
import type { OutboxHandler } from "@ibm/platform";
import { MESSAGE_EMAIL_DELAY_SECONDS, type DailyDigest, type DeliverEmail, type EmailJob, type MessageEmailRule, type NotifyOnEvent } from "@ibm/modules/notifications";
import { JOBS } from "./jobs.js";

const logger = new Logger("Notifications");

/** Outbox -> in-app notifications now, emails as send-email jobs (UC-16, SDD 10.1). */
export function notificationsOutboxHandler(boss: PgBoss, notify: NotifyOnEvent, messages: MessageEmailRule): OutboxHandler {
  return async (event) => {
    const payload = event.payload as Record<string, unknown>;
    if (event.type === "MessageSent") {
      const conversationId = String(payload.conversationId);
      const recipientId = String(payload.recipientId);
      if (await messages.shouldSchedule(conversationId, recipientId))
        await boss.send(JOBS.messageEmailCheck, { conversationId, recipientId, messageId: String(payload.messageId) }, {
          startAfter: MESSAGE_EMAIL_DELAY_SECONDS,
          singletonKey: `${conversationId}:${recipientId}`,
        });
      return;
    }
    for (const job of await notify.handle({ id: event.id, type: event.type, payload }))
      await boss.send(JOBS.sendEmail, job, { singletonKey: job.key });
  };
}

export async function registerNotificationJobs(boss: PgBoss, deliver: DeliverEmail, messages: MessageEmailRule, digest?: DailyDigest): Promise<void> {
  if (digest)
    await boss.work(JOBS.dailyDigest, { batchSize: 1 }, async () => {
      for (const job of await digest.jobs(new Date())) await boss.send(JOBS.sendEmail, job, { singletonKey: job.key });
    });
  await boss.work<EmailJob>(JOBS.sendEmail, { batchSize: 1 }, async ([job]) => {
    if (job) await deliver.run(job.data);
  });
  await boss.work<{ conversationId: string; recipientId: string; messageId: string }>(JOBS.messageEmailCheck, { batchSize: 1 }, async ([job]) => {
    if (!job) return;
    const { conversationId, recipientId, messageId } = job.data;
    const email = await messages.check(conversationId, recipientId, messageId);
    if (!email) return;
    if ((await deliver.run(email)) === "SENT") {
      await messages.markSent(conversationId, recipientId, new Date());
      logger.log(`unread-message email sent for ${conversationId}`);
    }
  });
}
