import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@ibm/db";
import { uuidv7 } from "@ibm/shared";
import { writeAudit } from "./audit.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("writeAudit (integration)", () => {
  const db = createPrismaClient();
  afterAll(() => db.$disconnect());

  it("records actor, action, target and reason", async () => {
    const targetId = uuidv7();
    await db.$transaction((tx) =>
      writeAudit(tx, { actorId: uuidv7(), actorRole: "ADMINISTRATOR", action: "PROJECT_HIDDEN", targetType: "project", targetId, reason: "spam" }),
    );
    const row = await db.auditLog.findFirstOrThrow({ where: { targetId } });
    expect(row).toMatchObject({ action: "PROJECT_HIDDEN", reason: "spam", actorRole: "ADMINISTRATOR" });
  });
});
