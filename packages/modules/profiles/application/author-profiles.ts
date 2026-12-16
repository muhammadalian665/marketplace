import { NotFoundError, ValidationError } from "@ibm/shared";
import { isCountryCode } from "../domain/country.js";
import type { PortfolioMedia, ProfilesStore } from "./ports.js";

export interface AuthorProfileView {
  bio: string | null;
  country: string | null;
  photoMediaId: string | null;
  /** Shown only once the image is APPROVED (BRULE-13). */
  photoUrl: string | null;
  photoStatus: string | null;
}

const UNUSABLE = new Set(["REJECTED", "DELETED", "RESTRICTED"]);

/** FR-PROF-01: author profile (bio, country, optional photo). Display name lives on the account (PATCH /me). */
export class AuthorProfiles {
  constructor(private readonly store: ProfilesStore, private readonly media?: PortfolioMedia) {}

  async get(userId: string): Promise<AuthorProfileView> {
    const p = (await this.store.getAuthorProfile(userId)) ?? { bio: null, country: null, photoMediaId: null };
    return this.view(p);
  }

  async put(userId: string, data: { bio: string | null; country: string | null; photoMediaId?: string | null }): Promise<AuthorProfileView> {
    if (data.country !== null && !isCountryCode(data.country))
      throw new ValidationError([{ field: "country", message: "Use a two-letter country code, such as GB." }]);
    const current = await this.store.getAuthorProfile(userId);
    const photoMediaId = data.photoMediaId === undefined ? current?.photoMediaId ?? null : data.photoMediaId;
    if (photoMediaId && photoMediaId !== current?.photoMediaId) {
      const m = this.media && (await this.media.describe([photoMediaId])).get(photoMediaId);
      if (!m || m.ownerId !== userId) throw new NotFoundError("Media");
      if (m.purpose !== "AVATAR" || UNUSABLE.has(m.status))
        throw new ValidationError([{ field: "photoMediaId", message: "Upload a profile photo image." }]);
    }
    const saved = await this.store.saveAuthorProfile(userId, { bio: data.bio?.trim() || null, country: data.country, photoMediaId });
    // A replaced or removed photo leaves public delivery (SAD 16).
    if (current?.photoMediaId && current.photoMediaId !== photoMediaId) await this.media?.deleteOwned(userId, current.photoMediaId);
    return this.view(saved);
  }

  /** Projects reference the author's profile row (D-31); other modules call this, never the table. */
  async ensureExists(userId: string): Promise<void> {
    await this.store.ensureAuthorProfile(userId);
  }

  private async view(p: { bio: string | null; country: string | null; photoMediaId: string | null }): Promise<AuthorProfileView> {
    const m = p.photoMediaId && this.media ? (await this.media.describe([p.photoMediaId])).get(p.photoMediaId) : undefined;
    return { ...p, photoUrl: m?.urls?.thumb ?? null, photoStatus: m?.status ?? null };
  }
}
