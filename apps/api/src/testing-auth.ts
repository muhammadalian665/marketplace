import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { PrismaClient } from "@ibm/db";
import { testConfig } from "./testing.js";

/** Registers a user and returns a session cookie, for API tests. */
export async function signedInUser(app: NestFastifyApplication, role: "AUTHOR" | "ILLUSTRATOR"): Promise<{ cookie: string; email: string; userId: string }> {
  const origin = testConfig.PUBLIC_WEB_URL;
  const remoteAddress = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const email = `${role.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const password = "violet-kite-harbour-9";
  const reg = await app.inject({ method: "POST", url: "/api/v1/auth/register", headers: { origin }, remoteAddress, payload: { email, password, displayName: "Tester", role } });
  const r = await app.inject({ method: "POST", url: "/api/v1/auth/sessions", headers: { origin }, remoteAddress, payload: { email, password } });
  return { cookie: String(r.headers["set-cookie"]).split(";")[0]!, email, userId: reg.json().userId };
}

/** An administrator whose session has passed MFA (SAD 14), for admin API tests. */
export async function signedInAdmin(app: NestFastifyApplication, db: PrismaClient): Promise<{ cookie: string; email: string; userId: string }> {
  const u = await signedInUser(app, "AUTHOR");
  await db.user.update({ where: { id: u.userId }, data: { role: "ADMINISTRATOR", emailVerifiedAt: new Date() } });
  await db.session.updateMany({ where: { userId: u.userId }, data: { mfaVerified: true } });
  return u;
}
