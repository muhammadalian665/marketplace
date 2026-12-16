import type { IllustratorProfileState } from "../domain/illustrator-profile.js";

export interface AuthorProfileData {
  bio: string | null;
  country: string | null;
}

export interface ProfilesStore {
  getAuthorProfile(userId: string): Promise<AuthorProfileData | null>;
  saveAuthorProfile(userId: string, data: AuthorProfileData): Promise<AuthorProfileData>;
  /** Locks the row; null if none exists yet. */
  getIllustratorProfile(userId: string): Promise<IllustratorProfileState | null>;
  saveIllustratorProfile(state: IllustratorProfileState, expectedVersion: number | null): Promise<void>;
  transaction<T>(fn: (store: ProfilesStore) => Promise<T>): Promise<T>;
}
