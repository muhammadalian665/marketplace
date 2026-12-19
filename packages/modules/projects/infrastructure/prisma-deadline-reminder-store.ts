import type { PrismaClient } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import type { DeadlineReminderStore, PastDeadlineProject } from "../application/deadline-reminders.js";

export class PrismaDeadlineReminderStore implements DeadlineReminderStore {
  constructor(private readonly db: PrismaClient) {}

  async dueForReminder(today: string, limit: number): Promise<PastDeadlineProject[]> {
    const rows = await this.db.$queryRaw<{ id: string; author_id: string; deadline: Date }[]>`
      SELECT p.id, p.author_id, p.deadline FROM projects p
      WHERE p.status = 'OPEN' AND p.deadline < ${today}::date
        AND NOT EXISTS (
          SELECT 1 FROM outbox_events e
          WHERE e.type = 'ProjectDeadlinePassed' AND e.aggregate_id = p.id
            AND e.payload->>'deadline' = to_char(p.deadline, 'YYYY-MM-DD'))
      ORDER BY p.deadline LIMIT ${limit}`;
    return rows.map((r) => ({ id: r.id, authorId: r.author_id, deadline: r.deadline.toISOString().slice(0, 10) }));
  }

  async remind(p: PastDeadlineProject, at: Date): Promise<void> {
    await this.db.$transaction((tx) =>
      writeOutbox(tx, [{ type: "ProjectDeadlinePassed", aggregateType: "project", aggregateId: p.id, payload: { projectId: p.id, authorId: p.authorId, deadline: p.deadline }, occurredAt: at }]),
    );
  }
}
