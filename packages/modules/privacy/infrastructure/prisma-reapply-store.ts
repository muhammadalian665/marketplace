import type { PrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import type { ReapplyStore } from "../application/reapply-deletion-log.js";

export class PrismaReapplyStore implements ReapplyStore {
  constructor(private readonly db: PrismaClient) {}

  async allHashes(): Promise<string[]> {
    return (await this.db.deletionLog.findMany({ select: { userIdHash: true } })).map((r) => r.userIdHash);
  }

  async restoredButErased(hashes: readonly string[]): Promise<string[]> {
    if (hashes.length === 0) return [];
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE status <> 'DELETED' AND encode(sha256(id::text::bytea), 'hex') = ANY(${hashes as string[]}::text[])`;
    return rows.map((r) => r.id);
  }

  async queueErasure(userId: string, at: Date): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.deletionRequest.updateMany({ where: { userId, status: { in: ["PENDING", "PROCESSING"] } }, data: { status: "CANCELLED" } });
      await tx.deletionRequest.create({ data: { id: uuidv7(at.getTime()), userId, isErasureRequest: true, status: "PENDING", scheduledFor: at } });
      await tx.user.update({ where: { id: userId }, data: { status: "PENDING_DELETION" } });
      await tx.session.deleteMany({ where: { userId } });
    });
  }
}
