import { NotFoundError, ValidationError } from "@ibm/shared";
import type { IdentityStore } from "./ports.js";

/** IANA time zones the runtime knows; timestamps are shown in the user's zone (D-02). */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** GET and PATCH /me: display name and time zone (SDD 5.2). */
export class AccountSettings {
  constructor(private readonly store: IdentityStore) {}

  async get(userId: string): Promise<{ email: string; displayName: string; timeZone: string }> {
    const s = await this.store.transaction((uow) => uow.getAccountSettings(userId));
    if (!s) throw new NotFoundError("User");
    return s;
  }

  async update(userId: string, changes: { displayName?: string; timeZone?: string }) {
    if (changes.timeZone !== undefined && !isValidTimeZone(changes.timeZone))
      throw new ValidationError([{ field: "timeZone", message: "Unknown time zone." }]);
    return this.store.transaction((uow) => uow.updateAccountSettings(userId, changes));
  }
}
