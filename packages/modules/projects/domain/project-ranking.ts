/** Project search score (SDD 11.2): same structure as illustrators, deadline proximity instead of availability. */
export interface ProjectRankingInput {
  id: string;
  styleIds: string[];
  genreId: string;
  ageGroupId: string;
  /** Budget in the viewer's currency, or null when not comparable. */
  budgetMax: number | null;
  deadline: string;
}

export interface ProjectRankingQuery {
  styleId?: string;
  genreId?: string;
  ageGroupId?: string;
  /** The illustrator's expected price in the viewer's currency. */
  priceFloor?: number;
  today: string;
}

const days = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

export function projectRelevance(p: ProjectRankingInput, q: ProjectRankingQuery): number {
  const style = q.styleId ? (p.styleIds.includes(q.styleId) ? 1 : 0) : 1;
  const asked = [q.genreId ? p.genreId === q.genreId : null, q.ageGroupId ? p.ageGroupId === q.ageGroupId : null].filter((x) => x !== null);
  const ageGenre = asked.length === 0 ? 1 : asked.every(Boolean) ? 1 : asked.some(Boolean) ? 0.5 : 0;
  const budget = q.priceFloor === undefined ? 1 : p.budgetMax === null ? 0 : p.budgetMax >= q.priceFloor ? 1 : Math.max(0, 1 - (q.priceFloor - p.budgetMax) / q.priceFloor / 0.5);
  // More time to deliver scores higher; 60 days or more is a full score.
  const time = Math.max(0, Math.min(1, days(q.today, p.deadline) / 60));
  return Math.round((0.35 * style + 0.2 * ageGenre + 0.2 * budget + 0.15 * time + 0.1) * 1000) / 1000;
}

/** 0.1 bands, then a stable per-seed shuffle (D-43). */
export function projectBandOrder<T extends { id: string; score: number }>(items: T[], seed: string): T[] {
  const h = (id: string) => {
    let x = 0x811c9dc5;
    const t = `${id}:${seed}`;
    for (let i = 0; i < t.length; i++) x = Math.imul(x ^ t.charCodeAt(i), 0x01000193) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x85ebca6b) >>> 0;
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  };
  return [...items].sort((a, b) => Math.floor(b.score * 10) - Math.floor(a.score * 10) || h(a.id) - h(b.id));
}
