/** What the relevance score reads about one eligible illustrator (SDD 11.2). */
export interface RankingCandidate {
  userId: string;
  styleIds: string[];
  genreIds: string[];
  ageGroupIds: string[];
  /** 32-page price range already converted to the viewer's currency, or null when not comparable. */
  priceMin: number | null;
  priceMax: number | null;
  availability: "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";
  availableFrom: string | null;
  /** ts_rank of the keywords, 0 when none were given. */
  keywordRank: number;
  lastActiveAt: Date | null;
}

export interface RankingQuery {
  styleIds: string[];
  genreId?: string;
  ageGroupId?: string;
  /** Budget window in the viewer's currency, already scaled to the project's page count. */
  budgetMin?: number;
  budgetMax?: number;
  deadline?: string;
  hasKeywords: boolean;
  now: Date;
}

/** 1 when ranges overlap; falls linearly to 0 at 50% outside (SDD 11.2). */
function priceFit(c: RankingCandidate, q: RankingQuery): number {
  if (q.budgetMax === undefined) return 1;
  if (c.priceMin === null || c.priceMax === null) return 0;
  const lo = q.budgetMin ?? 0;
  const hi = q.budgetMax;
  if (c.priceMin <= hi && c.priceMax >= lo) return 1;
  const gap = c.priceMin > hi ? (c.priceMin - hi) / hi : (lo - c.priceMax) / Math.max(lo, 1);
  return Math.max(0, 1 - gap / 0.5);
}

function availability(c: RankingCandidate, q: RankingQuery): number {
  if (c.availability === "AVAILABLE") return 1;
  if (c.availability === "LIMITED") return 0.6;
  if (c.availableFrom && q.deadline && c.availableFrom < q.deadline) return 0.4;
  return 0;
}

/** Weighted relevance score in [0, 1] (SDD 11.2, D-48 activity modifier). */
export function relevance(c: RankingCandidate, q: RankingQuery): number {
  const style = q.styleIds.length ? q.styleIds.filter((s) => c.styleIds.includes(s)).length / q.styleIds.length : 1;
  const ageGenreAsked = [q.genreId ? c.genreIds.includes(q.genreId) : null, q.ageGroupId ? c.ageGroupIds.includes(q.ageGroupId) : null].filter((x) => x !== null);
  const ageGenre = ageGenreAsked.length === 0 ? 1 : ageGenreAsked.every(Boolean) ? 1 : ageGenreAsked.some(Boolean) ? 0.5 : 0;
  const keyword = q.hasKeywords ? Math.min(1, c.keywordRank / 0.1) : 1;
  let score = 0.35 * style + 0.2 * ageGenre + 0.2 * priceFit(c, q) + 0.15 * availability(c, q) + 0.1 * keyword;
  const inactive = !c.lastActiveAt || q.now.getTime() - c.lastActiveAt.getTime() > 30 * 86_400_000;
  if (inactive) score *= 0.9;
  return Math.round(score * 1000) / 1000;
}

/**
 * Bands of 0.1, best first; within a band the order is a hash of (id, session seed), so every
 * eligible illustrator gets a fair turn and paging stays stable for the session (D-43).
 */
export function bandOrder<T extends { userId: string; score: number }>(items: T[], seed: string): T[] {
  const h = (id: string) => fnv1a(`${id}:${seed}`);
  return [...items].sort((a, b) => {
    const band = Math.floor(b.score * 10) - Math.floor(a.score * 10);
    return band !== 0 ? band : h(a.userId) < h(b.userId) ? -1 : 1;
  });
}

/** FNV-1a: a small, stable, dependency-free hash for the shuffle (not for security). */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Final avalanche (murmur3 fmix32) so near-identical inputs still spread evenly.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
