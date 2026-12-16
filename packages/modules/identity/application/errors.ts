import { RuleViolationError } from "@ibm/shared";

/** D-88: registering an email that already has an account is a visible 409. */
export class EmailTakenError extends RuleViolationError {
  constructor() {
    super("D-88", "This email is already registered. Sign in or reset your password.");
  }
}
