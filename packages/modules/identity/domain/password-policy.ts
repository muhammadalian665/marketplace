import { RuleViolationError } from "@ibm/shared";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * A small built-in list of the most common passwords. The infrastructure layer adds
 * a breached-password check (SAD section 14) through BreachedPasswordPort.
 */
const COMMON = new Set([
  "123456789012", "password1234", "qwertyuiopas", "111111111111", "000000000000",
  "passwordpassword", "iloveyou1234", "abcdefghijkl", "123412341234", "qwerty123456",
  "password123!", "welcome12345", "letmein12345", "adminadmin12", "changeme1234",
]);

/** Password rules (SAD section 14): at least 12 characters, not a common password. */
export function assertAcceptablePassword(password: string, context: { email: string; displayName: string }): void {
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH)
    throw new RuleViolationError("password-too-short", `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (length > MAX_PASSWORD_LENGTH)
    throw new RuleViolationError("password-too-long", `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`);
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password))
    throw new RuleViolationError("password-common", "This password is too common. Choose another.");
  const localPart = context.email.split("@")[0]?.toLowerCase() ?? "";
  if ((localPart.length >= 4 && lower.includes(localPart)) || lower === context.displayName.toLowerCase())
    throw new RuleViolationError("password-personal", "Password must not contain your email or name.");
}
