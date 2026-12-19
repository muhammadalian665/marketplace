import { uuidv7 } from "@ibm/shared";
import { MATRIX, recipientSide } from "../domain/matrix.js";
import type { EmailJob, NotificationStore } from "./ports.js";

export interface OutboxEventLike {
  id: string;
  type: string;
  payload: Record<string, unknown>;
}

/** UC-16: turns one domain event into in-app notifications and email jobs (SDD 10.2, FR-NOTIF-01, 05). */
export class NotifyOnEvent {
  constructor(private readonly store: NotificationStore, private readonly webUrl: string) {}

  async handle(event: OutboxEventLike): Promise<EmailJob[]> {
    // Material edits go to every active candidate and the selected illustrator (SDD 10.2).
    if (event.type === "ProjectMaterialEdited" && typeof event.payload.projectId === "string") {
      const jobs: EmailJob[] = [];
      for (const candidacyId of await this.store.activeCandidacies(event.payload.projectId))
        jobs.push(...(await this.handleOne({ ...event, payload: { ...event.payload, candidacyId } })));
      return jobs;
    }
    return this.handleOne(event);
  }

  private async handleOne(event: OutboxEventLike): Promise<EmailJob[]> {
    const rule = MATRIX[event.type];
    if (!rule) return [];
    const side = recipientSide(rule, event.type, event.payload);
    if (!side) return [];
    const ctx = await this.store.context(event.payload);
    if (!ctx) return [];
    const userId = side === "AUTHOR" ? ctx.authorId : ctx.illustratorId;
    const otherName = side === "AUTHOR" ? ctx.illustratorName : ctx.authorName;
    const title = rule.title({ projectTitle: ctx.projectTitle, otherName });
    const link = event.type === "IllustratorReviewed" ? "/account/illustrator-profile" : side === "AUTHOR" ? `/projects/${ctx.projectId}` : "/my-applications";
    if (rule.inApp) await this.store.insert({ id: uuidv7(), userId, eventId: event.id, type: event.type, title, link });
    if (rule.email !== "IMMEDIATE") return [];
    if (side === "ILLUSTRATOR" && ctx.authorId && (await this.store.isBlocked(ctx.illustratorId, ctx.authorId))) return [];
    return [{
      key: `${event.id}:${userId}`,
      userId,
      template: event.type,
      category: rule.category,
      subject: title,
      text: `${title}.\n\nOpen it here: ${this.webUrl}${link}\n\nYou can change which emails you get in your account settings.`,
    }];
  }
}
