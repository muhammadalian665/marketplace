import type { Tx } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";

/** One audit entry (NFR-AUD-01, SAD section 22). The table is append-only for the app role. */
export interface AuditEntry {
  actorId: string | null;
  actorRole: "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR" | "SYSTEM";
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  correlationId?: string;
}

export async function writeAudit(tx: Tx, entry: AuditEntry, at: Date = new Date()): Promise<string> {
  const id = uuidv7(at.getTime());
  await tx.auditLog.create({
    data: {
      id,
      actorId: entry.actorId,
      actorRole: entry.actorRole,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      reason: entry.reason ?? null,
      beforeSummary: (entry.before as object | undefined) ?? undefined,
      afterSummary: (entry.after as object | undefined) ?? undefined,
      correlationId: entry.correlationId ?? null,
      createdAt: at,
      updatedAt: at,
    },
  });
  return id;
}
