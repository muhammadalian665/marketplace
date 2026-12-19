import type { PrismaClient } from "@ibm/db";
import type { Metrics, MetricsReader } from "../application/metrics.js";

const n = (v: unknown) => Number(v ?? 0);
const share = (part: unknown, whole: unknown) => (n(whole) === 0 ? null : Math.round((n(part) / n(whole)) * 1000) / 10);

export class PrismaMetricsReader implements MetricsReader {
  constructor(private readonly db: PrismaClient) {}

  async read(from: Date, to: Date): Promise<Omit<Metrics, "period">> {
    const [row] = await this.db.$queryRaw<Record<string, unknown>[]>`
      WITH cohort AS (
        SELECT id, published_at FROM projects WHERE published_at >= ${from} AND published_at < ${to}
      )
      SELECT
        (SELECT count(*) FROM illustrator_profiles WHERE review_status = 'APPROVED') AS approved_illustrators,
        (SELECT count(DISTINCT author_id) FROM projects WHERE published_at IS NOT NULL) AS authors_published,
        (SELECT count(*) FROM users WHERE created_at >= ${from} AND created_at < ${to}) AS new_users,
        (SELECT count(*) FROM cohort) AS cohort,
        (SELECT count(*) FROM cohort p WHERE EXISTS (
            SELECT 1 FROM candidacies c JOIN invitations i ON i.candidacy_id = c.id
            WHERE c.project_id = p.id AND i.sent_at <= p.published_at + interval '14 days')) AS invited_14,
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY h) FROM (
            SELECT extract(epoch FROM (min(c.created_at) - p.published_at)) / 3600 AS h
            FROM cohort p JOIN candidacies c ON c.project_id = p.id AND c.source = 'APPLICATION'
            GROUP BY p.id, p.published_at) t) AS median_hours,
        (SELECT count(*) FROM cohort p WHERE EXISTS (
            SELECT 1 FROM selections s WHERE s.project_id = p.id AND s.selected_at <= p.published_at + interval '60 days')) AS matched_60,
        (SELECT count(*) FROM audit_log WHERE action IN ('illustrator.approve', 'illustrator.reject') AND created_at >= ${from} AND created_at < ${to}) AS reviews_decided,
        (SELECT count(*) FROM illustrator_profiles WHERE review_status = 'PENDING_REVIEW') AS reviews_pending,
        (SELECT extract(epoch FROM (now() - min(updated_at))) / 3600 FROM illustrator_profiles WHERE review_status = 'PENDING_REVIEW') AS oldest_wait,
        (SELECT count(*) FROM selections WHERE cancelled_at IS NULL AND selected_at >= ${from} AND selected_at < ${to}) AS matched,
        (SELECT count(*) FROM selections s JOIN conversations v ON v.candidacy_id = s.candidacy_id
          WHERE s.cancelled_at IS NULL AND s.selected_at >= ${from} AND s.selected_at < ${to}
            AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = v.id AND m.sender_id = v.author_id)
            AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = v.id AND m.sender_id = v.illustrator_id)) AS matched_two_way,
        (SELECT count(*) FROM reports WHERE status IN ('OPEN', 'IN_REVIEW')) AS open_reports,
        (SELECT count(*) FROM reports WHERE created_at >= ${from} AND created_at < ${to}) AS reports_received`;
    const r = row ?? {};
    const totals = (await this.db.$queryRaw<{ total: bigint }[]>`
      SELECT sum(impressions)::bigint AS total FROM search_impressions_daily WHERE day >= current_date - 30
      GROUP BY illustrator_id ORDER BY total DESC`).map((t) => Number(t.total));
    const all = totals.reduce((a, b) => a + b, 0);
    const top = totals.slice(0, Math.max(1, Math.ceil(totals.length * 0.1))).reduce((a, b) => a + b, 0);
    return {
      community: { approvedIllustrators: n(r.approved_illustrators), authorsWithPublishedProject: n(r.authors_published), newUsers: n(r.new_users) },
      invitationWithin14Days: { cohort: n(r.cohort), share: share(r.invited_14, r.cohort) },
      medianHoursToFirstApplication: r.median_hours == null ? null : Math.round(n(r.median_hours) * 10) / 10,
      reviews: { decided: n(r.reviews_decided), pending: n(r.reviews_pending), oldestWaitingHours: r.oldest_wait == null ? null : Math.floor(n(r.oldest_wait)) },
      matchedWithin60Days: { cohort: n(r.cohort), share: share(r.matched_60, r.cohort) },
      matchedWithTwoWayMessages: { matched: n(r.matched), share: share(r.matched_two_way, r.matched) },
      moderation: { openReports: n(r.open_reports), reportsReceived: n(r.reports_received) },
      fairness: { topDecileShare: share(top, all), threshold: 35 },
    };
  }
}
