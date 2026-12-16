import type { ProfilesStore } from "./ports.js";

/** Display names come from the Identity module's facade (SDD 2, rule 5). */
export interface DisplayNames {
  get(userId: string): Promise<{ displayName: string }>;
}

/**
 * Answers the Media module's WatermarkLookup port (D-35): the illustrator's name when
 * they opted in, otherwise null. Media defines the port, so no module cycle forms (SAD 13).
 */
export class WatermarkText {
  constructor(private readonly store: ProfilesStore, private readonly names: DisplayNames) {}

  async watermarkTextFor(ownerId: string): Promise<string | null> {
    const profile = await this.store.transaction((s) => s.getIllustratorProfile(ownerId));
    if (!profile?.watermarkOptIn) return null;
    return `© ${(await this.names.get(ownerId)).displayName}`;
  }
}
