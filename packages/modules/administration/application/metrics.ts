/** D-68 dashboard metrics: live aggregate queries over a chosen period, cohort-based (FR-ADMIN-01, BR-10). */
export interface Metrics {
  period: { from: string; to: string };
  community: { approvedIllustrators: number; authorsWithPublishedProject: number; newUsers: number };
  /** BR-02: of projects published in the period, the share with an author invitation within 14 days. */
  invitationWithin14Days: { cohort: number; share: number | null };
  /** BR-03: median hours from publishing to the first application, for projects published in the period. */
  medianHoursToFirstApplication: number | null;
  /** BR-04: profile reviews decided in the period, the queue now and its oldest wait. */
  reviews: { decided: number; pending: number; oldestWaitingHours: number | null };
  /** BR-05: of projects published in the period, the share selected within 60 days. */
  matchedWithin60Days: { cohort: number; share: number | null };
  /** BR-06: of projects matched in the period, the share where both sides wrote messages. */
  matchedWithTwoWayMessages: { matched: number; share: number | null };
  moderation: { openReports: number; reportsReceived: number };
  /** BR-08, D-82: share of the last 30 days' impressions taken by the most-shown 10%; alert above 35%. */
  fairness: { topDecileShare: number | null; threshold: number };
}

export interface MetricsReader {
  read(from: Date, to: Date): Promise<Omit<Metrics, "period">>;
}

export class Dashboard {
  constructor(private readonly reader: MetricsReader) {}

  async metrics(from: string, to: string): Promise<Metrics> {
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(new Date(`${to}T00:00:00Z`).getTime() + 86_400_000);
    return { period: { from, to }, ...(await this.reader.read(start, end)) };
  }
}
