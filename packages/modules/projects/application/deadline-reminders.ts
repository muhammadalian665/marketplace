import { utcDate } from "../domain/project.js";

export interface PastDeadlineProject {
  id: string;
  authorId: string;
  deadline: string;
}

export interface DeadlineReminderStore {
  /** OPEN projects whose deadline passed and whose author was not yet reminded for this deadline. */
  dueForReminder(today: string, limit: number): Promise<PastDeadlineProject[]>;
  /** Writes ProjectDeadlinePassed; the (project, deadline) pair is reminded once. */
  remind(p: PastDeadlineProject, at: Date): Promise<void>;
}

/**
 * deadline-check job (SDD 10.1, FR-PROJ-06, FR-PROJ-07): a project past its deadline already
 * takes no new candidates (D-76); this reminds the author once to update it or close it (D-32).
 */
export class DeadlineReminders {
  constructor(private readonly store: DeadlineReminderStore) {}

  async run(now: Date): Promise<number> {
    let total = 0;
    for (;;) {
      const due = await this.store.dueForReminder(utcDate(now), 200);
      for (const p of due) await this.store.remind(p, now);
      total += due.length;
      if (due.length < 200) return total;
    }
  }
}
