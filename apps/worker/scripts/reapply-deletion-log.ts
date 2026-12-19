/**
 * Runbook step after any backup restore (D-66, FR-PRIV-04):
 *   pnpm --filter @ibm/worker exec tsx scripts/reapply-deletion-log.ts <file-with-one-hash-per-line>
 * The file is the copy of the deletion log kept outside the database (the restricted bucket's
 * deletion-log/ keys). Accounts erased after the backup are queued for erasure again; the
 * account-erasure job then finishes them.
 */
import { readFileSync } from "node:fs";
import { createPrismaClient } from "@ibm/db";
import { PrismaReapplyStore, ReapplyDeletionLog } from "@ibm/modules/privacy";

const file = process.argv[2];
const hashes = file ? readFileSync(file, "utf8").split(/\s+/).filter((h) => /^[0-9a-f]{64}$/.test(h)) : [];
const db = createPrismaClient();
const users = await new ReapplyDeletionLog(new PrismaReapplyStore(db)).run(hashes, new Date());
console.log(`queued ${users.length} account(s) for erasure`);
await db.$disconnect();
