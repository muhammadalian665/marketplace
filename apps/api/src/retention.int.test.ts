import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { uuidv7 } from "@ibm/shared";
import { PrismaReapplyStore, PrismaRetentionStore, ReapplyDeletionLog, RetentionSweep, userIdHash } from "@ibm/modules/privacy";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("privacy: retention sweep and deletion-log re-apply (FR-PRIV-03, 04, D-65, D-66)", () => {
  let app: NestFastifyApplication;
  const db = testDb();

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("removes audit rows past 24 months, old published outbox rows and expired export files", async () => {
    const old = new Date(Date.now() - 25 * 30 * 86_400_000);
    const auditId = uuidv7();
    await db.auditLog.create({ data: { id: auditId, actorRole: "SYSTEM", action: "test.old", targetType: "test", targetId: uuidv7(), createdAt: old } });
    const outboxId = uuidv7();
    await db.outboxEvent.create({ data: { id: outboxId, type: "Test", aggregateType: "test", aggregateId: uuidv7(), payload: {}, occurredAt: old, publishedAt: old } });
    const u = await signedInUser(app, "AUTHOR");
    const exportId = uuidv7();
    await db.dataExportRequest.create({ data: { id: exportId, userId: u.userId, status: "COMPLETED", storageKey: "x/y.json", readyAt: old, expiresAt: old } });

    const removed: string[] = [];
    const r = await new RetentionSweep(new PrismaRetentionStore(db), async (k) => void removed.push(k)).run(new Date());
    // The audit purge needs the migration role; with the app role it is skipped (-1), never forced.
    if (r.audit === -1) expect(await db.auditLog.count({ where: { id: auditId } })).toBe(1);
    else expect(await db.auditLog.count({ where: { id: auditId } })).toBe(0);
    expect(await db.outboxEvent.count({ where: { id: outboxId } })).toBe(0);
    expect(removed).toContain("x/y.json");
    expect((await db.dataExportRequest.findUniqueOrThrow({ where: { id: exportId } })).storageKey).toBeNull();
  });

  it("queues erasure again for accounts a restore brought back", async () => {
    const u = await signedInUser(app, "AUTHOR");
    const users = await new ReapplyDeletionLog(new PrismaReapplyStore(db)).run([userIdHash(u.userId)], new Date());
    expect(users).toEqual([u.userId]);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe("PENDING_DELETION");
    expect(await db.deletionRequest.count({ where: { userId: u.userId, isErasureRequest: true, status: "PENDING" } })).toBe(1);
  });
});
