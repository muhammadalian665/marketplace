/**
 * Creates an administrator account. Public registration only offers AUTHOR and
 * ILLUSTRATOR (FR-AUTH-01), so administrators are created by a maintainer here.
 * The administrator must enrol TOTP at first sign-in (FR-AUTH-05).
 *
 *   ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... pnpm --filter @ibm/api create-admin
 *
 * The password is read from the environment so it never lands in shell history.
 */
import { createPrismaClient } from "@ibm/db";
import { writeAudit } from "@ibm/platform";
import { Argon2PasswordHasher, assertAcceptablePassword } from "@ibm/modules/identity";
import { uuidv7 } from "@ibm/shared";

const email = process.env.ADMIN_EMAIL?.trim();
const displayName = process.env.ADMIN_NAME?.trim();
const password = process.env.ADMIN_PASSWORD;
if (!email || !displayName || !password) {
  console.error("ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD are required.");
  process.exit(1);
}
assertAcceptablePassword(password, { email, displayName });

const db = createPrismaClient();
try {
  const passwordHash = await new Argon2PasswordHasher().hash(password);
  const now = new Date();
  const id = uuidv7(now.getTime());
  await db.$transaction(async (tx) => {
    await tx.user.create({ data: { id, email, displayName, passwordHash, role: "ADMINISTRATOR", status: "ACTIVE", emailVerifiedAt: now } });
    await writeAudit(tx, { actorId: null, actorRole: "SYSTEM", action: "ADMIN_CREATED", targetType: "user", targetId: id, reason: "create-admin script" }, now);
  });
  console.log(`Administrator created: ${id}. Sign in and enrol TOTP to use admin features.`);
} finally {
  await db.$disconnect();
}
