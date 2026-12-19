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
  /**
   * Approved, visible illustrator ids for discovery, newest change first, after a cursor id;
   * account status and portfolio size are checked by the caller (SDD 11.1).
   */
  listListableCandidates(q: { styleId?: string; genreId?: string; ageGroupId?: string; limit: number; after?: { updatedAt: Date; userId: string } }): Promise<{ userId: string; updatedAt: Date }[]>;
  /** Eligible illustrators (SDD 11.1) matching the hard filters, with what the score needs. */
  rankingCandidates(q: { styleId?: string; genreId?: string; ageGroupId?: string; q?: string; availability?: string; limit: number }): Promise<RankingRow[]>;
  recordImpressions(illustratorIds: string[], day: string): Promise<void>;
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

export interface RankingRow {
  userId: string;
  styleIds: string[];
  genreIds: string[];
  ageGroupIds: string[];
  priceMin32Minor: number | null;
  priceMax32Minor: number | null;
  priceCurrency: string | null;
  availability: "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";
  availableFrom: string | null;
  keywordRank: number;
  lastActiveAt: Date | null;
}
