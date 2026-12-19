import { Prisma, type PrismaClient, type Tx } from "@ibm/db";
import { money, RuleViolationError, isCurrency, type Money } from "@ibm/shared";
import { MIN_PORTFOLIO_IMAGES, type IllustratorProfileState } from "../domain/illustrator-profile.js";
import type { AuthorProfileData, PortfolioItemRecord, ProfilesStore, RankingRow } from "../application/ports.js";

type Db = PrismaClient | Tx;

function toMoney(minor: bigint | null, currency: string | null): Money | null {
  return minor === null || !currency || !isCurrency(currency) ? null : money(minor, currency);
}

export class PrismaProfilesStore implements ProfilesStore {
  constructor(private readonly db: Db) {}

  async getAuthorProfile(userId: string): Promise<AuthorProfileData | null> {
    return this.db.authorProfile.findUnique({ where: { userId }, select: { bio: true, country: true, photoMediaId: true } });
  }

  async ensureAuthorProfile(userId: string): Promise<void> {
    await this.db.authorProfile.upsert({ where: { userId }, create: { userId }, update: {}, select: { userId: true } });
  }

  async saveAuthorProfile(userId: string, data: AuthorProfileData): Promise<AuthorProfileData> {
    return this.db.authorProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: { ...data, version: { increment: 1 } },
      select: { bio: true, country: true, photoMediaId: true },
    });
  }

  async getIllustratorProfile(userId: string): Promise<IllustratorProfileState | null> {
    await this.db.$queryRaw`SELECT 1 FROM illustrator_profiles WHERE user_id = ${userId}::uuid FOR UPDATE`;
    const p = await this.db.illustratorProfile.findUnique({
      where: { userId },
      include: { styles: { select: { styleId: true } }, genres: { select: { genreId: true } }, ageGroups: { select: { ageGroupId: true } } },
    });
    if (!p) return null;
    return {
      userId: p.userId, bio: p.bio, country: p.country,
      styleIds: p.styles.map((x) => x.styleId), genreIds: p.genres.map((x) => x.genreId), ageGroupIds: p.ageGroups.map((x) => x.ageGroupId),
      priceMin32: toMoney(p.priceMin32Minor, p.priceCurrency), priceMax32: toMoney(p.priceMax32Minor, p.priceCurrency),
      perSpreadRate: toMoney(p.perSpreadRateMinor, p.priceCurrency),
      availability: p.availability, availableFrom: p.availableFrom ? p.availableFrom.toISOString().slice(0, 10) : null,
      booksIllustrated: p.booksIllustrated, watermarkOptIn: p.watermarkOptIn,
      reviewStatus: p.reviewStatus, rejectionReason: p.rejectionReason, visibility: p.visibility, version: p.version,
    };
  }

  async saveIllustratorProfile(s: IllustratorProfileState, expectedVersion: number | null): Promise<void> {
    const data = {
      bio: s.bio, country: s.country,
      priceMin32Minor: s.priceMin32?.amountMinor ?? null, priceMax32Minor: s.priceMax32?.amountMinor ?? null,
      priceCurrency: s.priceMin32?.currency ?? null, perSpreadRateMinor: s.perSpreadRate?.amountMinor ?? null,
      availability: s.availability, availableFrom: s.availableFrom ? new Date(`${s.availableFrom}T00:00:00Z`) : null,
      booksIllustrated: s.booksIllustrated, watermarkOptIn: s.watermarkOptIn,
      reviewStatus: s.reviewStatus, rejectionReason: s.rejectionReason, visibility: s.visibility, version: s.version,
    };
    if (expectedVersion === null) {
      await this.db.illustratorProfile.create({ data: { userId: s.userId, ...data } });
    } else {
      const r = await this.db.illustratorProfile.updateMany({ where: { userId: s.userId, version: expectedVersion }, data });
      if (r.count !== 1) throw new RuleViolationError("stale", "The profile was changed by another request. Reload and try again.");
    }
    const userId = s.userId;
    await this.db.illustratorStyle.deleteMany({ where: { illustratorId: userId } });
    await this.db.illustratorGenre.deleteMany({ where: { illustratorId: userId } });
    await this.db.illustratorAgeGroup.deleteMany({ where: { illustratorId: userId } });
    if (s.styleIds.length) await this.db.illustratorStyle.createMany({ data: s.styleIds.map((styleId) => ({ illustratorId: userId, styleId })) });
    if (s.genreIds.length) await this.db.illustratorGenre.createMany({ data: s.genreIds.map((genreId) => ({ illustratorId: userId, genreId })) });
    if (s.ageGroupIds.length) await this.db.illustratorAgeGroup.createMany({ data: s.ageGroupIds.map((ageGroupId) => ({ illustratorId: userId, ageGroupId })) });
  }

  async listPortfolio(userId: string): Promise<PortfolioItemRecord[]> {
    return this.db.portfolioItem.findMany({
      where: { illustratorId: userId }, orderBy: { position: "asc" },
      select: { id: true, mediaAssetId: true, position: true, caption: true },
    });
  }

  async insertPortfolioItem(item: PortfolioItemRecord & { illustratorId: string }): Promise<void> {
    await this.db.portfolioItem.create({ data: item });
  }

  async updatePortfolioCaption(userId: string, itemId: string, caption: string | null): Promise<boolean> {
    return (await this.db.portfolioItem.updateMany({ where: { id: itemId, illustratorId: userId }, data: { caption } })).count === 1;
  }

  async setPortfolioPositions(userId: string, orderedIds: readonly string[]): Promise<void> {
    for (const [position, id] of orderedIds.entries())
      await this.db.portfolioItem.updateMany({ where: { id, illustratorId: userId }, data: { position } });
  }

  async deletePortfolioItem(userId: string, itemId: string): Promise<{ mediaAssetId: string } | null> {
    const item = await this.db.portfolioItem.findFirst({ where: { id: itemId, illustratorId: userId }, select: { mediaAssetId: true } });
    if (!item) return null;
    await this.db.portfolioItem.delete({ where: { id: itemId } });
    return item;
  }

  async listListableCandidates(q: { styleId?: string; genreId?: string; ageGroupId?: string; q?: string; availability?: "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK"; priceUpTo?: number; currency?: string; limit: number; after?: { updatedAt: Date; userId: string } }) {
    const matching = q.q
      ? (await this.db.$queryRaw<{ user_id: string }[]>`
          SELECT ip.user_id FROM illustrator_profiles ip JOIN users u ON u.id = ip.user_id
          WHERE ip.search @@ websearch_to_tsquery('english', ${q.q}) OR u.display_name ILIKE ${`%${q.q.replace(/[%_\\]/g, "")}%`}
          LIMIT 2000`).map((r) => r.user_id)
      : null;
    return this.db.illustratorProfile.findMany({
      where: {
        ...(matching ? { userId: { in: matching } } : {}),
        ...(q.availability ? { availability: q.availability } : {}),
        ...(q.priceUpTo !== undefined ? { priceMin32Minor: { lte: q.priceUpTo }, ...(q.currency ? { priceCurrency: q.currency } : {}) } : {}),
        reviewStatus: "APPROVED",
        visibility: "VISIBLE",
        ...(q.styleId ? { styles: { some: { styleId: q.styleId } } } : {}),
        ...(q.genreId ? { genres: { some: { genreId: q.genreId } } } : {}),
        ...(q.ageGroupId ? { ageGroups: { some: { ageGroupId: q.ageGroupId } } } : {}),
        ...(q.after
          ? { OR: [{ updatedAt: { lt: q.after.updatedAt } }, { updatedAt: q.after.updatedAt, userId: { lt: q.after.userId } }] }
          : {}),
      },
      select: { userId: true, updatedAt: true },
      orderBy: [{ updatedAt: "desc" }, { userId: "desc" }],
      take: q.limit,
    });
  }

  async rankingCandidates(q: { styleId?: string; genreId?: string; ageGroupId?: string; q?: string; availability?: string; limit: number }): Promise<RankingRow[]> {
    const kw = q.q ? Prisma.sql`ts_rank(ip.search, websearch_to_tsquery('english', ${q.q}))` : Prisma.sql`0`;
    const kwFilter = q.q
      ? Prisma.sql`AND (ip.search @@ websearch_to_tsquery('english', ${q.q}) OR u.display_name ILIKE ${`%${q.q.replace(/[%_\\]/g, "")}%`})`
      : Prisma.empty;
    const rows = await this.db.$queryRaw<{
      user_id: string; style_ids: string[]; genre_ids: string[]; age_ids: string[]; price_min: bigint | null; price_max: bigint | null;
      price_currency: string | null; availability: RankingRow["availability"]; available_from: Date | null; kw: number; last_active: Date | null;
    }[]>`
      SELECT ip.user_id,
        COALESCE((SELECT array_agg(style_id::text) FROM illustrator_styles WHERE illustrator_id = ip.user_id), '{}') AS style_ids,
        COALESCE((SELECT array_agg(genre_id::text) FROM illustrator_genres WHERE illustrator_id = ip.user_id), '{}') AS genre_ids,
        COALESCE((SELECT array_agg(age_group_id::text) FROM illustrator_age_groups WHERE illustrator_id = ip.user_id), '{}') AS age_ids,
        ip.price_min_32_minor AS price_min, ip.price_max_32_minor AS price_max, ip.price_currency, ip.availability, ip.available_from,
        ${kw}::float8 AS kw,
        (SELECT max(last_seen_at) FROM sessions s WHERE s.user_id = ip.user_id) AS last_active
      FROM illustrator_profiles ip JOIN users u ON u.id = ip.user_id
      WHERE ip.review_status = 'APPROVED' AND ip.visibility = 'VISIBLE' AND u.status = 'ACTIVE'
        AND (SELECT count(*) FROM portfolio_items pi JOIN media_assets m ON m.id = pi.media_asset_id
             WHERE pi.illustrator_id = ip.user_id AND m.status = 'APPROVED') >= ${MIN_PORTFOLIO_IMAGES}
        ${q.styleId ? Prisma.sql`AND EXISTS (SELECT 1 FROM illustrator_styles x WHERE x.illustrator_id = ip.user_id AND x.style_id = ${q.styleId}::uuid)` : Prisma.empty}
        ${q.genreId ? Prisma.sql`AND EXISTS (SELECT 1 FROM illustrator_genres x WHERE x.illustrator_id = ip.user_id AND x.genre_id = ${q.genreId}::uuid)` : Prisma.empty}
        ${q.ageGroupId ? Prisma.sql`AND EXISTS (SELECT 1 FROM illustrator_age_groups x WHERE x.illustrator_id = ip.user_id AND x.age_group_id = ${q.ageGroupId}::uuid)` : Prisma.empty}
        ${q.availability ? Prisma.sql`AND ip.availability = ${q.availability}::"Availability"` : Prisma.empty}
        ${kwFilter}
      LIMIT ${q.limit}`;
    return rows.map((r) => ({
      userId: r.user_id, styleIds: r.style_ids, genreIds: r.genre_ids, ageGroupIds: r.age_ids,
      priceMin32Minor: r.price_min === null ? null : Number(r.price_min), priceMax32Minor: r.price_max === null ? null : Number(r.price_max),
      priceCurrency: r.price_currency, availability: r.availability, availableFrom: r.available_from?.toISOString().slice(0, 10) ?? null,
      keywordRank: Number(r.kw), lastActiveAt: r.last_active,
    }));
  }

  async recordImpressions(illustratorIds: string[], day: string): Promise<void> {
    if (!illustratorIds.length) return;
    await this.db.$executeRaw`
      INSERT INTO search_impressions_daily (day, illustrator_id, impressions, updated_at)
      SELECT ${day}::date, id, 1, now() FROM unnest(${illustratorIds}::uuid[]) AS id
      ON CONFLICT (day, illustrator_id) DO UPDATE SET impressions = search_impressions_daily.impressions + 1, updated_at = now()`;
  }

  transaction<T>(fn: (store: ProfilesStore) => Promise<T>): Promise<T> {
    if (!("$transaction" in this.db)) return fn(this);
    return (this.db as PrismaClient).$transaction((tx) => fn(new PrismaProfilesStore(tx)));
  }
}
