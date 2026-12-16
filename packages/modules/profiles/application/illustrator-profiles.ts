import { StaleVersionError, ValidationError } from "@ibm/shared";
import { IllustratorProfile, type IllustratorProfileEdit, type IllustratorProfileState } from "../domain/illustrator-profile.js";
import { isCountryCode } from "../domain/country.js";
import type { ProfilesStore } from "./ports.js";

/** Taxonomy validation, provided by the Administration module's reference data. */
export interface TaxonomyValidator {
  assertActive(kind: "styles" | "genres" | "ageGroups", ids: readonly string[], field?: string): Promise<void>;
}

export interface ApprovedImageCounter {
  approvedCount(userId: string): Promise<number>;
}

export const ProfileEvents = { SubmittedForReview: "profiles.submitted-for-review" } as const;

/** FR-PROF-02, FR-PROF-04 and FR-PROF-05: the illustrator's own profile. */
export class IllustratorProfiles {
  constructor(
    private readonly store: ProfilesStore,
    private readonly taxonomy: TaxonomyValidator,
    private readonly images?: ApprovedImageCounter,
    private readonly emit?: (event: { type: string; aggregateId: string; payload: Record<string, unknown> }) => Promise<void>,
  ) {}

  /** What is still missing before review (BRULE-01), for the profile page checklist. */
  async missingForSubmission(userId: string): Promise<string[]> {
    const state = await this.get(userId);
    return IllustratorProfile.restore(state).missingForSubmission(this.images ? await this.images.approvedCount(userId) : 0);
  }

  /** FR-PROF-04: submit or resubmit for review (D-08); needs 6 approved images (D-87). */
  async submit(userId: string): Promise<IllustratorProfileState> {
    const approved = this.images ? await this.images.approvedCount(userId) : 0;
    const state = await this.store.transaction(async (s) => {
      const existing = await s.getIllustratorProfile(userId);
      const p = existing ? IllustratorProfile.restore(existing) : IllustratorProfile.create(userId);
      const before = existing ? p.state.version : null;
      p.submitForReview(approved);
      await s.saveIllustratorProfile(p.state, before);
      return p.state;
    });
    await this.emit?.({ type: ProfileEvents.SubmittedForReview, aggregateId: userId, payload: { userId } });
    return state;
  }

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
