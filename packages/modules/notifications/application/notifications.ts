import type { Clock } from "@ibm/shared";
import { PREFERENCE_CATEGORIES, type PreferenceCategory } from "../domain/matrix.js";
import type { NotificationRecord, NotificationStore } from "./ports.js";

/** In-app notifications and email preferences for the signed-in user (FR-NOTIF-03, 05). */
export class Notifications {
  constructor(private readonly store: NotificationStore, private readonly clock: Clock) {}

  async list(userId: string): Promise<{ items: NotificationRecord[]; unread: number }> {
    const [items, unread] = await Promise.all([this.store.list(userId, 50), this.store.unreadCount(userId)]);
    return { items, unread };
  }

  markAllRead(userId: string): Promise<void> {
    return this.store.markAllRead(userId, this.clock.now());
  }

  async preferences(userId: string): Promise<Record<PreferenceCategory, boolean>> {
    const saved = await this.store.preferences(userId);
    // Marketing needs opt-in (D-40); everything else is on until switched off.
    return Object.fromEntries(PREFERENCE_CATEGORIES.map((c) => [c, saved[c] ?? c !== "marketing"])) as Record<PreferenceCategory, boolean>;
  }

  async update(userId: string, changes: Partial<Record<PreferenceCategory, boolean>>): Promise<Record<PreferenceCategory, boolean>> {
    for (const [c, on] of Object.entries(changes)) await this.store.setPreference(userId, c as PreferenceCategory, on as boolean);
    return this.preferences(userId);
  }
}
