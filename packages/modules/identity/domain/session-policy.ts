export type SessionRole = "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Session timeouts (SAD section 14): users 7 days idle / 30 days absolute; admins 30 min / 12 h. */
export const SESSION_TIMEOUTS: Record<"USER" | "ADMINISTRATOR", { idleMs: number; absoluteMs: number }> = {
  USER: { idleMs: 7 * DAY, absoluteMs: 30 * DAY },
  ADMINISTRATOR: { idleMs: 30 * 60 * 1000, absoluteMs: 12 * HOUR },
};

export function timeoutsFor(role: SessionRole) {
  return SESSION_TIMEOUTS[role === "ADMINISTRATOR" ? "ADMINISTRATOR" : "USER"];
}

export interface SessionTimes {
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

export function newSessionTimes(role: SessionRole, now: Date): Omit<SessionTimes, "revokedAt"> {
  const t = timeoutsFor(role);
  return { idleExpiresAt: new Date(now.getTime() + t.idleMs), absoluteExpiresAt: new Date(now.getTime() + t.absoluteMs) };
}

export function isSessionValid(s: SessionTimes, now: Date): boolean {
  return s.revokedAt === null && now < s.idleExpiresAt && now < s.absoluteExpiresAt;
}

/** Sliding idle expiry, never past the absolute lifetime. */
export function touchedIdleExpiry(role: SessionRole, s: SessionTimes, now: Date): Date {
  const idle = new Date(now.getTime() + timeoutsFor(role).idleMs);
  return idle < s.absoluteExpiresAt ? idle : s.absoluteExpiresAt;
}
