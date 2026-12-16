import type { AccountStatus, IdentityStore } from "./ports.js";

/** Identity facade for other modules: public name and account status only, never email (SAD 14). */
export class PublicAccounts {
  constructor(private readonly store: IdentityStore) {}

  get(userId: string): Promise<{ displayName: string; status: AccountStatus } | null> {
    return this.store.transaction((uow) => uow.getPublicAccount(userId));
  }
}
