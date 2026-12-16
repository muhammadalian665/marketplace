import { describe, expect, it } from "vitest";
import { RuleViolationError } from "@ibm/shared";
import { assertAcceptablePassword } from "./password-policy.js";
import { isSessionValid, newSessionTimes, touchedIdleExpiry } from "./session-policy.js";
import { isTokenUsable } from "./tokens.js";

const ctx = { email: "maryam.k@example.com", displayName: "Maryam K" };
const now = new Date("2026-12-16T10:00:00Z");

describe("password policy", () => {
  it("accepts a long, unusual password", () => expect(() => assertAcceptablePassword("violet-kite-harbour-9", ctx)).not.toThrow());
  it.each([
    ["short", "Sh0rt-pass"],
    ["common", "Password1234"],
    ["repeated", "aaaaaaaaaaaaaa"],
    ["contains email", "my-maryam.k-secret"],
  ])("refuses %s", (_label, pw) => expect(() => assertAcceptablePassword(pw, ctx)).toThrow(RuleViolationError));
});

describe("session policy", () => {
  it("gives administrators 30 minutes idle and 12 hours absolute", () => {
    const t = newSessionTimes("ADMINISTRATOR", now);
    expect(t.idleExpiresAt).toEqual(new Date("2026-12-16T10:30:00Z"));
    expect(t.absoluteExpiresAt).toEqual(new Date("2026-12-16T22:00:00Z"));
  });
  it("slides idle expiry but never past absolute", () => {
    const t = { ...newSessionTimes("AUTHOR", now), revokedAt: null };
    const late = new Date(now.getTime() + 29 * 86_400_000);
    expect(touchedIdleExpiry("AUTHOR", t, late)).toEqual(t.absoluteExpiresAt);
  });
  it("is invalid once revoked or expired", () => {
    const t = { ...newSessionTimes("AUTHOR", now), revokedAt: null };
    expect(isSessionValid(t, now)).toBe(true);
    expect(isSessionValid({ ...t, revokedAt: now }, now)).toBe(false);
    expect(isSessionValid(t, new Date(now.getTime() + 8 * 86_400_000))).toBe(false);
  });
});

describe("tokens", () => {
  it("are single-use and expire", () => {
    const exp = new Date(now.getTime() + 1000);
    expect(isTokenUsable({ expiresAt: exp, usedAt: null }, now)).toBe(true);
    expect(isTokenUsable({ expiresAt: exp, usedAt: now }, now)).toBe(false);
    expect(isTokenUsable({ expiresAt: exp, usedAt: null }, exp)).toBe(false);
  });
});
