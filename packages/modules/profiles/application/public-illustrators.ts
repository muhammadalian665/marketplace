import { NotFoundError, type MoneyJson, moneyToJson } from "@ibm/shared";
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

/** Opaque cursor over (updatedAt, userId), newest first (SDD 5.1 pagination). */
function encodeCursor(c: { updatedAt: Date; userId: string }): string {
  return Buffer.from(`${c.updatedAt.toISOString()}|${c.userId}`).toString("base64url");
}

function decodeCursor(c: string | undefined): { updatedAt: Date; userId: string } | undefined {
  if (!c) return undefined;
  const [at, userId] = Buffer.from(c, "base64url").toString("utf8").split("|");
  const updatedAt = new Date(at ?? "");
  return userId && !Number.isNaN(updatedAt.getTime()) ? { updatedAt, userId } : undefined;
}

/** GET /illustrators/{id}: public profile and portfolio (FR-DISC-01 eligibility, SDD 11.1, BRULE-02). */
export class PublicIllustrators {
  constructor(
    private readonly store: ProfilesStore,
    private readonly portfolio: Portfolio,
    private readonly accounts: PublicAccountLookup,
    private readonly reference: ReferenceNames,
  ) {}

  /**
   * GET /illustrators: publicly listable illustrators with their approved work (FR-DISC-01,
   * SDD 11.1). Each candidate passes the same checks as the single profile, so nothing
   * appears in the list that its own page would hide.
   */
  async list(filters: IllustratorFilters, limit: number, cursor: string | undefined): Promise<{ items: PublicIllustrator[]; nextCursor: string | null }> {
    const size = Math.min(Math.max(1, limit), 50);
    const rows = await this.store.listListableCandidates({ ...filters, limit: size + 1, after: decodeCursor(cursor) });
    const page = rows.slice(0, size);
    const items: PublicIllustrator[] = [];
    for (const r of page) {
      try {
        items.push(await this.get(r.userId));
      } catch (e) {
        if (!(e instanceof NotFoundError)) throw e;
      }
    }
    return { items, nextCursor: rows.length > size ? encodeCursor(page[page.length - 1]!) : null };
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
