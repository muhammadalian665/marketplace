import type { IllustratorProfileState } from "../domain/illustrator-profile.js";

export interface AuthorProfileData {
  bio: string | null;
  country: string | null;
  photoMediaId: string | null;
}

export interface ProfilesStore {
  getAuthorProfile(userId: string): Promise<AuthorProfileData | null>;
  saveAuthorProfile(userId: string, data: AuthorProfileData): Promise<AuthorProfileData>;
  /** Creates an empty author profile row if there is none; leaves an existing one untouched. */
  ensureAuthorProfile(userId: string): Promise<void>;
  /** Locks the row; null if none exists yet. */
  getIllustratorProfile(userId: string): Promise<IllustratorProfileState | null>;
  saveIllustratorProfile(state: IllustratorProfileState, expectedVersion: number | null): Promise<void>;
  transaction<T>(fn: (store: ProfilesStore) => Promise<T>): Promise<T>;
  listPortfolio(userId: string): Promise<PortfolioItemRecord[]>;
  insertPortfolioItem(item: PortfolioItemRecord & { illustratorId: string }): Promise<void>;
  updatePortfolioCaption(userId: string, itemId: string, caption: string | null): Promise<boolean>;
  setPortfolioPositions(userId: string, orderedIds: readonly string[]): Promise<void>;
  deletePortfolioItem(userId: string, itemId: string): Promise<{ mediaAssetId: string } | null>;
}

export interface PortfolioItemRecord {
  id: string;
  mediaAssetId: string;
  position: number;
  caption: string | null;
}

/** What Profiles needs from the Media module's facade (SDD 2, rule 5). */
export interface PortfolioMedia {
  describe(ids: readonly string[]): Promise<Map<string, {
    id: string; ownerId: string; purpose: string; status: string;
    urls: { large: string; thumb: string; watermarked: string | null } | null;
  }>>;
  deleteOwned(ownerId: string, id: string): Promise<void>;
}
