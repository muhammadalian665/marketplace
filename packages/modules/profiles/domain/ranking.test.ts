import { describe, expect, it } from "vitest";
import { bandOrder, relevance, type RankingCandidate } from "./ranking.js";

const now = new Date("2027-01-10T00:00:00Z");
const base: RankingCandidate = {
  userId: "a", styleIds: ["s1", "s2"], genreIds: ["g"], ageGroupIds: ["k"], priceMin: 100_000, priceMax: 200_000,
  availability: "AVAILABLE", availableFrom: null, keywordRank: 0, lastActiveAt: now,
};

describe("relevance score (SDD 11.2)", () => {
  it("gives a perfect match 1 and applies each weight", () => {
    expect(relevance(base, { styleIds: ["s1"], genreId: "g", ageGroupId: "k", budgetMax: 150_000, hasKeywords: false, now })).toBe(1);
    expect(relevance(base, { styleIds: ["s1", "s9"], hasKeywords: false, now })).toBeCloseTo(0.825);
    expect(relevance({ ...base, availability: "LIMITED" }, { styleIds: [], hasKeywords: false, now })).toBeCloseTo(0.94);
  });

  it("price fit falls to 0 at 50% outside the budget, and inactivity costs 10%", () => {
    expect(relevance({ ...base, priceMin: 300_000, priceMax: 400_000 }, { styleIds: [], budgetMax: 200_000, hasKeywords: false, now })).toBeCloseTo(0.8);
    expect(relevance({ ...base, lastActiveAt: new Date("2026-01-01") }, { styleIds: [], hasKeywords: false, now })).toBeCloseTo(0.9);
  });

  it("orders by band, then by a stable per-seed shuffle", () => {
    const items = [{ userId: "x", score: 0.71 }, { userId: "y", score: 0.79 }, { userId: "z", score: 0.95 }];
    const a = bandOrder(items, "seed-1");
    expect(a[0]!.userId).toBe("z");
    expect(bandOrder(items, "seed-1")).toEqual(a);
    const orders = new Set(Array.from({ length: 20 }, (_, i) => `seed-${i}`).map((s) => bandOrder(items, s).map((i) => i.userId).join()));
    expect(orders.size).toBe(2);
  });
});
