import { bandOrder, relevance, type RankingCandidate } from "../domain/ranking.js";
import { convertMinor, NotFoundError, usableSnapshot, type Clock, type FxSnapshot, type MoneyJson, moneyToJson } from "@ibm/shared";
import { IllustratorProfile } from "../domain/illustrator-profile.js";
import type { Portfolio } from "./portfolio.js";
import type { ProfilesStore } from "./ports.js";

export interface PublicAccountLookup {
  get(userId: string): Promise<{ displayName: string; status: string } | null>;
}

export interface ReferenceNames {
  list(kind: "styles" | "genres" | "ageGroups"): Promise<{ id: string; slug: string; name: string }[]>;
}

export interface PublicIllustrator {
  id: string;
  displayName: string;
  bio: string | null;
  country: string | null;
  styles: { slug: string; name: string }[];
  genres: { slug: string; name: string }[];
  ageGroups: { slug: string; name: string }[];
  priceMin32: MoneyJson | null;
  priceMax32: MoneyJson | null;
  perSpreadRate: MoneyJson | null;
  availability: string;
  availableFrom: string | null;
  booksIllustrated: number | null;
  portfolio: { id: string; caption: string | null; image: string; thumb: string }[];
}

export interface IllustratorFilters {
  styleId?: string;
  genreId?: string;
  ageGroupId?: string;
  /** Keywords over name and bio (ADR-008). */
  q?: string;
  availability?: "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";
  /** 32-page price ceiling in minor units of `currency`; same currency only until FX lands. */
  priceUpTo?: number;
  currency?: string;
}

/** Offset cursor into the ranked, session-seeded order (stable for the seed, D-43). */
const encodeOffset = (n: number) => Buffer.from(`o:${n}`).toString("base64url");
function decodeOffset(c: string | undefined): number {
  const m = c ? /^o:(\d+)$/.exec(Buffer.from(c, "base64url").toString("utf8")) : null;
  return m ? Number(m[1]) : 0;
}

/** At most this many eligible candidates are scored per search. */
const CANDIDATE_LIMIT = 500;

/** GET /illustrators/{id}: public profile and portfolio (FR-DISC-01 eligibility, SDD 11.1, BRULE-02). */
export class PublicIllustrators {
  constructor(
    private readonly store: ProfilesStore,
    private readonly portfolio: Portfolio,
    private readonly accounts: PublicAccountLookup,
    private readonly reference: ReferenceNames,
    private readonly fx: () => Promise<FxSnapshot | null> = async () => null,
    private readonly clock: Clock = { now: () => new Date() },
  ) {}

  /**
   * GET /illustrators: publicly listable illustrators with their approved work (FR-DISC-01,
   * SDD 11.1). Each candidate passes the same checks as the single profile, so nothing
   * appears in the list that its own page would hide.
   */
  async list(
    filters: IllustratorFilters & { seed?: string; pageCount?: number },
    limit: number,
    cursor: string | undefined,
  ): Promise<{ items: PublicIllustrator[]; nextCursor: string | null; fx: { date: string } | null }> {
    const size = Math.min(Math.max(1, limit), 50);
    const now = this.clock.now();
    const snapshot = usableSnapshot(await this.fx(), now);
    const viewer = filters.currency ?? null;
    const scale = (filters.pageCount ?? 32) / 32;
    const rows = await this.store.rankingCandidates({ ...filters, limit: CANDIDATE_LIMIT });
    const scored = rows
      .map((r) => {
        // Compare in the viewer's currency through USD; without fresh rates only the same currency compares (SDD 11.4).
        const conv = (v: number | null) => (v === null || !r.priceCurrency ? null : viewer ? convertMinor(Math.round(v * scale), r.priceCurrency, viewer, snapshot) : Math.round(v * scale));
        const c: RankingCandidate = {
          userId: r.userId, styleIds: r.styleIds, genreIds: r.genreIds, ageGroupIds: r.ageGroupIds,
          priceMin: conv(r.priceMin32Minor), priceMax: conv(r.priceMax32Minor), availability: r.availability,
          availableFrom: r.availableFrom, keywordRank: r.keywordRank, lastActiveAt: r.lastActiveAt,
        };
        return c;
      })
      .filter((c) => filters.priceUpTo === undefined || (c.priceMin !== null && c.priceMin <= filters.priceUpTo))
      .map((c) => ({
        userId: c.userId,
        score: relevance(c, {
          styleIds: filters.styleId ? [filters.styleId] : [], genreId: filters.genreId, ageGroupId: filters.ageGroupId,
          budgetMax: filters.priceUpTo, hasKeywords: !!filters.q, now,
        }),
      }));
    const ordered = bandOrder(scored, filters.seed ?? now.toISOString().slice(0, 13));
    const offset = decodeOffset(cursor);
    const page = ordered.slice(offset, offset + size);
    const items: PublicIllustrator[] = [];
    for (const r of page) {
      try {
        items.push(await this.get(r.userId));
      } catch (e) {
        if (!(e instanceof NotFoundError)) throw e;
      }
    }
    // FR-DISC-05: every served result card is an impression (D-82).
    await this.store.recordImpressions(items.map((i) => i.id), now.toISOString().slice(0, 10));
    return { items, nextCursor: offset + size < ordered.length ? encodeOffset(offset + size) : null, fx: viewer && snapshot ? { date: snapshot.date } : null };
  }

  async get(userId: string): Promise<PublicIllustrator> {
    const state = await this.store.transaction((s) => s.getIllustratorProfile(userId));
    const account = state ? await this.accounts.get(userId) : null;
    const items = state ? (await this.portfolio.list(userId)).filter((i) => i.status === "APPROVED" && i.urls) : [];
    // Everything that is not publicly listable looks the same from outside: not found.
    if (!state || account?.status !== "ACTIVE" || !IllustratorProfile.restore(state).isPubliclyListable(items.length))
      throw new NotFoundError("Illustrator");

    const named = async (kind: "styles" | "genres" | "ageGroups", ids: string[]) => {
      const all = await this.reference.list(kind);
      return all.filter((r) => ids.includes(r.id)).map((r) => ({ slug: r.slug, name: r.name }));
    };
    return {
      id: userId, displayName: account.displayName, bio: state.bio, country: state.country,
      styles: await named("styles", state.styleIds), genres: await named("genres", state.genreIds), ageGroups: await named("ageGroups", state.ageGroupIds),
      priceMin32: moneyToJson(state.priceMin32), priceMax32: moneyToJson(state.priceMax32), perSpreadRate: moneyToJson(state.perSpreadRate),
      availability: state.availability, availableFrom: state.availableFrom, booksIllustrated: state.booksIllustrated,
      // The watermarked copy is served when the illustrator opted in (D-35).
      portfolio: items.map((i) => ({ id: i.id, caption: i.caption, image: (state.watermarkOptIn && i.urls!.watermarked) || i.urls!.large, thumb: i.urls!.thumb })),
    };
  }
}
