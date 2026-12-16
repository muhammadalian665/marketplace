import { StaleVersionError, ValidationError } from "@ibm/shared";
import { IllustratorProfile, type IllustratorProfileEdit, type IllustratorProfileState } from "../domain/illustrator-profile.js";
import { isCountryCode } from "../domain/country.js";
import type { ProfilesStore } from "./ports.js";

/** Taxonomy validation, provided by the Administration module's reference data. */
export interface TaxonomyValidator {
  assertActive(kind: "styles" | "genres" | "ageGroups", ids: readonly string[], field?: string): Promise<void>;
}

/** FR-PROF-02 and FR-PROF-05: the illustrator's own profile. */
export class IllustratorProfiles {
  constructor(private readonly store: ProfilesStore, private readonly taxonomy: TaxonomyValidator) {}

  async get(userId: string): Promise<IllustratorProfileState> {
    return (await this.store.transaction((s) => s.getIllustratorProfile(userId))) ?? IllustratorProfile.create(userId).state;
  }

  /** Applies owner edits. ifMatch is the version the client last saw (ETag); a mismatch is 412. */
  async update(userId: string, changes: IllustratorProfileEdit, ifMatch: number | null): Promise<IllustratorProfileState> {
    if (changes.country && !isCountryCode(changes.country))
      throw new ValidationError([{ field: "country", message: "Use a two-letter country code, such as PK." }]);
    if (changes.styleIds) await this.taxonomy.assertActive("styles", dedupe(changes.styleIds), "styleIds");
    if (changes.genreIds) await this.taxonomy.assertActive("genres", dedupe(changes.genreIds), "genreIds");
    if (changes.ageGroupIds) await this.taxonomy.assertActive("ageGroups", dedupe(changes.ageGroupIds), "ageGroupIds");

    return this.store.transaction(async (s) => {
      const existing = await s.getIllustratorProfile(userId);
      const current = existing ? IllustratorProfile.restore(existing) : IllustratorProfile.create(userId);
      if (ifMatch !== null && ifMatch !== current.state.version) throw new StaleVersionError();
      const before = existing ? current.state.version : null;
      current.edit({
        ...changes,
        ...(changes.styleIds && { styleIds: dedupe(changes.styleIds) }),
        ...(changes.genreIds && { genreIds: dedupe(changes.genreIds) }),
        ...(changes.ageGroupIds && { ageGroupIds: dedupe(changes.ageGroupIds) }),
      });
      await s.saveIllustratorProfile(current.state, before);
      return current.state;
    });
  }
}

const dedupe = (ids: readonly string[]) => [...new Set(ids)];
