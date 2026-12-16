import { ValidationError } from "@ibm/shared";
import { isCountryCode } from "../domain/country.js";
import type { AuthorProfileData, ProfilesStore } from "./ports.js";

/** FR-PROF-01: author profile (bio, country). Display name lives on the account (PATCH /me). */
export class AuthorProfiles {
  constructor(private readonly store: ProfilesStore) {}

  async get(userId: string): Promise<AuthorProfileData> {
    return (await this.store.getAuthorProfile(userId)) ?? { bio: null, country: null };
  }

  async put(userId: string, data: AuthorProfileData): Promise<AuthorProfileData> {
    if (data.country !== null && !isCountryCode(data.country))
      throw new ValidationError([{ field: "country", message: "Use a two-letter country code, such as GB." }]);
    return this.store.saveAuthorProfile(userId, { bio: data.bio?.trim() || null, country: data.country });
  }
}
