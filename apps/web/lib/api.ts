/**
 * Typed client for the marketplace API (SDD 5). Same-origin requests to /api/v1, which
 * Next.js forwards to the API service. Hand-written until the API publishes its OpenAPI
 * document; then this file is replaced by the generated client (SDD 2, rule 4).
 */

export interface FieldProblem {
  field: string;
  message: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  correlationId?: string;
  errors?: FieldProblem[];
}

/** An RFC 9457 problem from the API. */
export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.detail ?? problem.title);
  }

  get status(): number {
    return this.problem.status;
  }

  /** Field errors keyed by field name, for showing next to inputs. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.problem.errors ?? []).map((e) => [e.field, e.message]));
  }
}

export interface MoneyJson {
  amountMinor: number;
  currency: Currency;
}

export const CURRENCIES = ["GBP", "USD", "EUR", "PKR", "CAD", "AUD", "INR"] as const;
export type Currency = (typeof CURRENCIES)[number];
export type Role = "AUTHOR" | "ILLUSTRATOR" | "ADMINISTRATOR";

export interface Me {
  userId: string;
  email: string;
  displayName: string;
  timeZone: string;
  role: Role;
  accountStatus: string;
  emailVerified: boolean;
  mfaRequired: boolean;
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

export interface SignInResult {
  userId: string;
  role: Role;
  mfaRequired: boolean;
  pendingDeletion: boolean;
  reactivated: boolean;
}

export interface SessionSummary {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string | null;
  current: boolean;
}

export type ProjectStatus = "DRAFT" | "OPEN" | "MATCHED" | "CLOSED";
export type ProjectVisibility = "PUBLIC" | "PRIVATE";

/** What an author writes about a book project (FR-PROJ-01). */
export interface ProjectInput {
  title: string;
  publicSummary: string;
  brief: string;
  ageGroupId: string;
  genreId: string;
  styleIds: string[];
  pageCount: number;
  budgetMin: MoneyJson;
  budgetMax: MoneyJson;
  /** Delivery date "YYYY-MM-DD". */
  deadline: string;
  visibility: ProjectVisibility;
}

export interface Project extends ProjectInput {
  id: string;
  authorId: string;
  status: ProjectStatus;
  moderationStatus: "VISIBLE" | "UNDER_REVIEW" | "HIDDEN";
  closeReason: string | null;
  publishedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** What GET /projects/{id} returns for the caller (FR-PROJ-04): the teaser has no brief. */
export type ProjectAccess = "owner" | "full" | "teaser";

export interface ProjectTeaser {
  id: string;
  access: ProjectAccess;
  authorName: string;
  title: string;
  publicSummary: string;
  ageGroupId: string;
  genreId: string;
  styleIds: string[];
  pageCount: number;
  budgetMin: MoneyJson;
  budgetMax: MoneyJson;
  deadline: string;
  status: ProjectStatus;
  publishedAt: string | null;
  /** Owners and approved illustrators only. */
  brief?: string;
}

export type CandidacyStatus =
  | "AWAITING_RESPONSE" | "CONSIDERING" | "SELECTED" | "DECLINED_BY_ILLUSTRATOR" | "REJECTED_BY_AUTHOR" | "WITHDRAWN_BY_ILLUSTRATOR"
  | "CLOSED_WITHOUT_RESPONSE" | "CLOSED_BY_SELECTION" | "CLOSED_BY_PROJECT" | "CLOSED_BY_MODERATION" | "SELECTION_CANCELLED";

/** The author's view of one candidate (GET /projects/{id}/candidacies). */
export interface Candidate {
  id: string;
  status: CandidacyStatus;
  source: "APPLICATION" | "INVITATION";
  illustratorId: string;
  illustratorName: string;
  message: string | null;
  createdAt: string;
  version: number;
  /** The pending invitation, if any (FR-CAND-04). */
  pendingInvitation: { id: string; expiresAt: string } | null;
}

/** An illustrator's own candidacy (GET /me/candidacies). */
export interface MyCandidacy {
  id: string;
  status: CandidacyStatus;
  source: "APPLICATION" | "INVITATION";
  projectId: string;
  projectTitle: string;
  message: string | null;
  createdAt: string;
  version: number;
  /** The pending invitation, if any (FR-CAND-03). */
  pendingInvitation: { id: string; expiresAt: string } | null;
}

export interface ReferenceItem {
  id: string;
  slug: string;
  name: string;
}

export interface AuthorProfile {
  bio: string | null;
  country: string | null;
  photoMediaId: string | null;
  /** Set only once the photo is APPROVED (BRULE-13). */
  photoUrl: string | null;
  photoStatus: MediaStatus | null;
}

/** PUT body: leave photoMediaId out to keep the current photo, or send null to remove it. */
export interface AuthorProfileInput {
  bio: string | null;
  country: string | null;
  photoMediaId?: string | null;
}

export type ReviewStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
export type Availability = "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";

export interface IllustratorProfileWithChecklist extends IllustratorProfile {
  missingForSubmission: string[];
}

export interface IllustratorProfile {
  bio: string | null;
  country: string | null;
  styleIds: string[];
  genreIds: string[];
  ageGroupIds: string[];
  priceMin32: MoneyJson | null;
  priceMax32: MoneyJson | null;
  perSpreadRate: MoneyJson | null;
  availability: Availability;
  availableFrom: string | null;
  booksIllustrated: number | null;
  watermarkOptIn: boolean;
  reviewStatus: ReviewStatus;
  rejectionReason: string | null;
  visibility: "VISIBLE" | "HIDDEN";
  version: number;
}

export interface PortfolioItem {
  id: string;
  mediaId: string;
  position: number;
  caption: string | null;
  status: MediaStatus;
  urls: { large: string; thumb: string; watermarked: string | null } | null;
}

export type MediaPurpose = "PORTFOLIO" | "AVATAR" | "ATTACHMENT";
export type MediaStatus = "PENDING_UPLOAD" | "PENDING_SCAN" | "APPROVED" | "NEEDS_REVIEW" | "REJECTED" | "RESTRICTED" | "DELETED";

export interface UploadIntent {
  mediaId: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  attachments: { id: string; fileName: string }[];
}

export interface Conversation {
  id: string;
  candidacyId: string;
  projectId: string;
  projectTitle: string;
  me: "AUTHOR" | "ILLUSTRATOR";
  otherParty: { userId: string; name: string };
  readOnly: boolean;
  canSend: boolean;
  candidacyStatus: CandidacyStatus;
  blocked: boolean;
  muted?: boolean;
}

export interface ConversationListItem extends Conversation {
  lastMessage: Message | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  link: string;
  readAt: string | null;
  createdAt: string;
}

export type EmailPreferences = Record<"candidacy_updates" | "message_emails" | "digests" | "marketing", boolean>;

export interface Favourite {
  targetType: "ILLUSTRATOR" | "PROJECT";
  targetId: string;
  label: string;
  createdAt: string;
}

export interface AdminMetrics {
  period: { from: string; to: string };
  community: { approvedIllustrators: number; authorsWithPublishedProject: number; newUsers: number };
  invitationWithin14Days: { cohort: number; share: number | null };
  medianHoursToFirstApplication: number | null;
  reviews: { decided: number; pending: number; oldestWaitingHours: number | null };
  matchedWithin60Days: { cohort: number; share: number | null };
  matchedWithTwoWayMessages: { matched: number; share: number | null };
  moderation: { openReports: number; reportsReceived: number };
}
export interface PendingReview { userId: string; displayName: string; bio: string | null; submittedAt: string; approvedImages: number; waitingHours: number }
export interface ReviewImage { id: string; ownerId: string; ownerName: string; purpose: string; createdAt: string; previewUrl: string }
export type ReportTarget = "PROFILE" | "PROJECT" | "IMAGE" | "MESSAGE";
export interface Report {
  id: string; reporterId: string; targetType: ReportTarget; targetId: string; reason: string; details: string | null;
  status: "OPEN" | "IN_REVIEW" | "ACTIONED" | "DISMISSED"; outcome: string | null; createdAt: string; targetLabel: string;
}
export interface AdminUser { id: string; email: string; displayName: string; role: string; status: string; reviewStatus: string | null; createdAt: string }
export interface AdminReferenceItem { id: string; slug: string; name: string; active: boolean; sortOrder: number }
export type ReferenceKind = "styles" | "genres" | "age-groups";

type Json = Record<string, unknown> | unknown[];

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: Json;
  headers?: Record<string, string>;
}

export interface ApiResponse<T> {
  data: T;
  etag: string | null;
}

/** Low-level request; throws ApiError for any non-2xx answer. */
export async function request<T>(path: string, opts: RequestOptions = {}, fetchImpl: typeof fetch = fetch): Promise<ApiResponse<T>> {
  const res = await fetchImpl(`/api/v1${path}`, {
    method: opts.method ?? "GET",
    credentials: "same-origin",
    headers: { accept: "application/json", ...(opts.body ? { "content-type": "application/json" } : {}), ...opts.headers },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    let problem: Problem;
    try {
      problem = (await res.json()) as Problem;
    } catch {
      problem = { type: "about:blank", title: res.statusText || "Request failed", status: res.status };
    }
    throw new ApiError({ ...problem, status: problem.status ?? res.status });
  }
  const data = res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  return { data, etag: res.headers.get("etag") };
}

const get = async <T>(path: string) => (await request<T>(path)).data;
const send = async <T>(method: RequestOptions["method"], path: string, body?: Json, headers?: Record<string, string>) =>
  (await request<T>(path, { method, body, headers })).data;

/** One function per API operation (SDD 5.2). */
export const api = {
  register: (b: { email: string; password: string; displayName: string; role: "AUTHOR" | "ILLUSTRATOR"; timeZone?: string }) =>
    send<{ userId: string; emailVerificationRequired: true }>("POST", "/auth/register", b),
  verifyEmail: (token: string) => send<void>("POST", "/auth/verify-email", { token }),
  signIn: (email: string, password: string) => send<SignInResult>("POST", "/auth/sessions", { email, password }),
  signOut: () => send<void>("DELETE", "/auth/sessions/current"),
  mfaStep: (proof: { code: string } | { recoveryCode: string }) => send<void>("POST", "/auth/sessions/current/mfa", proof),
  requestPasswordReset: (email: string) => send<{ status: "accepted" }>("POST", "/auth/password-reset", { email }),
  confirmPasswordReset: (token: string, newPassword: string) => send<void>("POST", "/auth/password-reset/confirm", { token, newPassword }),

  me: () => get<Me>("/me"),
  updateMe: (b: { displayName?: string; timeZone?: string }) => send<{ displayName: string; timeZone: string }>("PATCH", "/me", b),
  sessions: () => get<{ items: SessionSummary[] }>("/auth/sessions"),
  revokeSession: (id: string) => send<void>("DELETE", `/auth/sessions/${encodeURIComponent(id)}`),
  startMfaEnrollment: () => send<{ secret: string; provisioningUri: string }>("POST", "/me/mfa/enrollment"),
  confirmMfaEnrollment: (code: string) => send<{ recoveryCodes: string[] }>("POST", "/me/mfa/enrollment/confirmation", { code }),

  myProjects: () => get<{ items: Project[] }>("/me/projects"),
  /** The owner gets the full Project; others get a teaser or the full brief. */
  project: (id: string) => get<Project & { access: ProjectAccess; authorName: string }>(`/projects/${encodeURIComponent(id)}`),
  projectView: (id: string) => get<ProjectTeaser>(`/projects/${encodeURIComponent(id)}`),
  createProject: (b: ProjectInput) => send<Project>("POST", "/projects", b as unknown as Json),
  editProject: (id: string, b: Partial<ProjectInput>, version: number) =>
    request<Project>(`/projects/${encodeURIComponent(id)}`, { method: "PATCH", body: b as unknown as Json, headers: { "if-match": `"${version}"` } }).then((r) => r.data),
  closeProject: (id: string, reason: "COMPLETED" | "CLOSED_WITHOUT_MATCH") =>
    send<{ projectId: string; status: "CLOSED"; closeReason: string; closedCandidacies: number }>("POST", `/projects/${encodeURIComponent(id)}/closure`, { reason }),
  publishProject: (id: string) => send<Project>("POST", `/projects/${encodeURIComponent(id)}/publication`),
  apply: (projectId: string, message: string | null) => send<MyCandidacy>("POST", `/projects/${encodeURIComponent(projectId)}/applications`, { message }),
  candidates: (projectId: string) => get<{ items: Candidate[] }>(`/projects/${encodeURIComponent(projectId)}/candidacies`),
  myCandidacies: (status?: CandidacyStatus) => get<{ items: MyCandidacy[] }>(`/me/candidacies${status ? `?status=${status}` : ""}`),
  declineCandidate: (id: string) => send<{ id: string; status: CandidacyStatus }>("POST", `/candidacies/${encodeURIComponent(id)}/rejection`),
  selectCandidate: (id: string) => send<{ candidacyId: string; projectId: string; projectStatus: ProjectStatus; reopened: string[] }>("POST", `/candidacies/${encodeURIComponent(id)}/selection`),
  cancelSelection: (id: string) => send<{ candidacyId: string; projectId: string; projectStatus: ProjectStatus; reopened: string[] }>("DELETE", `/candidacies/${encodeURIComponent(id)}/selection`),
  invite: (projectId: string, illustratorId: string, message: string | null = null) =>
    send<Candidate>("POST", `/projects/${encodeURIComponent(projectId)}/invitations`, { illustratorId, message }),
  acceptInvitation: (id: string) => send<{ id: string; status: CandidacyStatus }>("POST", `/invitations/${encodeURIComponent(id)}/acceptance`),
  report: (b: { targetType: ReportTarget; targetId: string; reason: string; details?: string | null }) => send<{ id: string }>("POST", "/reports", b),
  admin: {
    metrics: (from: string, to: string) => get<AdminMetrics>(`/admin/metrics?from=${from}&to=${to}`),
    reviewQueue: () => get<{ items: PendingReview[] }>("/admin/review-queue"),
    decideReview: (userId: string, decision: "APPROVE" | "REJECT", reason?: string) =>
      send<{ reviewStatus: string }>("POST", `/admin/review-queue/${encodeURIComponent(userId)}/decision`, { decision, reason: reason ?? null }),
    media: () => get<{ items: ReviewImage[] }>("/admin/media"),
    decideMedia: (id: string, decision: "APPROVE" | "REJECT") => send<{ status: string }>("POST", `/admin/media/${encodeURIComponent(id)}/decision`, { decision }),
    reports: (status?: Report["status"]) => get<{ items: Report[] }>(`/admin/reports${status ? `?status=${status}` : ""}`),
    resolveReport: (id: string, status: "ACTIONED" | "DISMISSED", outcome: string) => send<void>("POST", `/admin/reports/${encodeURIComponent(id)}/resolution`, { status, outcome }),
    reportConversation: (id: string) => get<{ items: { id: string; senderName: string; body: string; createdAt: string }[] }>(`/admin/reports/${encodeURIComponent(id)}/conversation`),
    moderateProject: (id: string, action: "HIDE" | "RESTORE", reason: string, reportId?: string) =>
      send<void>("POST", `/admin/projects/${encodeURIComponent(id)}/moderation`, { action, reason, reportId: reportId ?? null }),
    suspend: (id: string, suspended: boolean, reason: string, reportId?: string) =>
      send<void>("POST", `/admin/users/${encodeURIComponent(id)}/suspension`, { suspended, reason, reportId: reportId ?? null }),
    users: (q: string) => get<{ items: AdminUser[] }>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    reference: (kind: ReferenceKind) => get<{ items: AdminReferenceItem[] }>(`/admin/reference/${kind}`),
    addReference: (kind: ReferenceKind, name: string) => send<{ id: string }>("POST", `/admin/reference/${kind}`, { name }),
    updateReference: (kind: ReferenceKind, id: string, change: { name?: string; active?: boolean }) =>
      send<void>("PATCH", `/admin/reference/${kind}/${encodeURIComponent(id)}`, change),
  },
  requestExport: () => send<{ id: string }>("POST", "/me/data-exports"),
  exportStatus: (id: string) =>
    get<{ id: string; status: "PENDING" | "PROCESSING" | "READY" | "EXPIRED" | "FAILED"; expiresAt: string | null; download: { json: string; files: { name: string; url: string }[] } | null }>(`/me/data-exports/${encodeURIComponent(id)}`),
  deletionStatus: () => get<{ scheduledFor: string | null; isErasureRequest: boolean }>("/me/deletion-request"),
  requestDeletion: (erasure: boolean) => send<{ scheduledFor: string }>("POST", "/me/deletion-request", { erasure }),
  cancelDeletion: () => send<void>("DELETE", "/me/deletion-request"),
  favourites: () => get<{ items: Favourite[] }>("/me/favourites"),
  favourite: (targetId: string) => send<void>("PUT", `/me/favourites/${encodeURIComponent(targetId)}`),
  unfavourite: (targetId: string) => send<void>("DELETE", `/me/favourites/${encodeURIComponent(targetId)}`),
  notifications: () => get<{ items: AppNotification[]; unread: number }>("/me/notifications"),
  readNotifications: () => send<void>("POST", "/me/notifications/read"),
  emailPreferences: () => get<EmailPreferences>("/me/notification-preferences"),
  updateEmailPreferences: (b: Partial<EmailPreferences>) => send<EmailPreferences>("PUT", "/me/notification-preferences", b),
  conversations: (cursor?: string) => get<{ items: ConversationListItem[]; nextCursor: string | null; unreadTotal: number }>(`/conversations${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  conversation: (id: string) => get<Conversation>(`/conversations/${encodeURIComponent(id)}`),
  messages: (id: string, before?: string) =>
    get<{ items: Message[]; nextCursor: string | null }>(`/conversations/${encodeURIComponent(id)}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`),
  /** The key makes a retried send safe (SDD 5.1, NFR-MSG-01). */
  sendMessage: (id: string, body: string, idempotencyKey: string, attachmentIds: string[] = []) =>
    send<Message>("POST", `/conversations/${encodeURIComponent(id)}/messages`, { body, attachmentIds }, { "idempotency-key": idempotencyKey }),
  attachmentUrl: (id: string) => get<{ url: string }>(`/attachments/${encodeURIComponent(id)}/url`),
  mute: (id: string, muted: boolean) => send<void>(muted ? "PUT" : "DELETE", `/conversations/${encodeURIComponent(id)}/mute`),
  blockAuthor: (authorId: string) => send<void>("POST", "/blocks", { authorId }),
  unblockAuthor: (authorId: string) => send<void>("DELETE", `/blocks/${encodeURIComponent(authorId)}`),
  markRead: (id: string, messageId: string) => send<void>("PUT", `/conversations/${encodeURIComponent(id)}/read-position`, { messageId }),
  declineInvitation: (id: string) => send<{ id: string; status: CandidacyStatus }>("POST", `/invitations/${encodeURIComponent(id)}/decline`),
  revokeInvitation: (id: string) => send<{ id: string; status: CandidacyStatus }>("DELETE", `/invitations/${encodeURIComponent(id)}`),
  withdraw: (id: string) => send<{ id: string; status: CandidacyStatus }>("POST", `/candidacies/${encodeURIComponent(id)}/withdrawal`),
  reference: (kind: "styles" | "genres" | "age-groups") => get<{ items: ReferenceItem[] }>(`/reference/${kind}`),

  authorProfile: () => get<AuthorProfile>("/me/author-profile"),
  saveAuthorProfile: (b: AuthorProfileInput) => send<AuthorProfile>("PUT", "/me/author-profile", b as unknown as Json),
  illustratorProfile: () => request<IllustratorProfileWithChecklist>("/me/illustrator-profile"),
  submitForReview: () => send<IllustratorProfile>("POST", "/me/illustrator-profile/submission"),
  portfolio: () => get<{ items: PortfolioItem[] }>("/me/portfolio-items"),
  addPortfolioItem: (mediaId: string, caption?: string) => send<PortfolioItem>("POST", "/me/portfolio-items", { mediaId, ...(caption ? { caption } : {}) }),
  reorderPortfolio: (order: string[]) => send<void>("PATCH", "/me/portfolio-items", { order }),
  captionPortfolioItem: (id: string, caption: string | null) => send<void>("PATCH", `/me/portfolio-items/${encodeURIComponent(id)}`, { caption }),
  deletePortfolioItem: (id: string) => send<void>("DELETE", `/me/portfolio-items/${encodeURIComponent(id)}`),
  saveIllustratorProfile: (b: Partial<Omit<IllustratorProfile, "reviewStatus" | "rejectionReason" | "version">>, etag: string | null) =>
    request<IllustratorProfile>("/me/illustrator-profile", { method: "PUT", body: b as Json, headers: etag ? { "if-match": etag } : {} }),

  uploadIntent: (purpose: MediaPurpose, sizeBytes: number, contentType: string) =>
    send<UploadIntent>("POST", "/media/upload-intents", { purpose, sizeBytes, contentType }),
  confirmUpload: (mediaId: string) => send<{ status: MediaStatus }>("POST", `/media/${encodeURIComponent(mediaId)}/confirm`),
  mediaStatus: (mediaId: string) => get<{ id: string; purpose: MediaPurpose; status: MediaStatus }>(`/media/${encodeURIComponent(mediaId)}`),
};

/**
 * ISO 4217 minor-unit exponents, which the API uses for amountMinor. Intl's display
 * digits differ for some currencies (it shows PKR with 0 decimals), so never use Intl
 * to convert between major and minor units.
 */
export const MINOR_UNITS: Record<Currency, number> = { GBP: 2, USD: 2, EUR: 2, PKR: 2, CAD: 2, AUD: 2, INR: 2 };

/** Formats minor units for display, always with the original currency (D-46). */
export function formatMoney(m: MoneyJson | null, locale = "en-GB"): string {
  if (!m) return "";
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency }).format(m.amountMinor / 10 ** MINOR_UNITS[m.currency]);
}

/** Converts minor units to the major amount for an input field. */
export function toMajor(m: MoneyJson | null): string {
  return m ? String(m.amountMinor / 10 ** MINOR_UNITS[m.currency]) : "";
}

/** Converts a user-typed major amount ("2,500.50") to minor units for the currency. */
export function toMinor(major: string, currency: Currency): number | null {
  const n = Number(major.replace(/[,\s]/g, ""));
  if (major.trim() === "" || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 10 ** MINOR_UNITS[currency]);
}

/** Limits checked in the browser before uploading; the server checks again (D-34, D-37). */
export const UPLOAD_LIMITS: Record<MediaPurpose, number> = { PORTFOLIO: 8 * 1024 * 1024, AVATAR: 8 * 1024 * 1024, ATTACHMENT: 5 * 1024 * 1024 };
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Signed direct upload (SAD 16 stages 1-3); returns the media id once confirmed. */
export async function uploadImage(file: File, purpose: MediaPurpose, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) throw new Error("Only JPEG, PNG and WebP images are accepted.");
  if (file.size > UPLOAD_LIMITS[purpose]) throw new Error(`Images must be at most ${UPLOAD_LIMITS[purpose] / (1024 * 1024)} MB.`);
  const intent = await api.uploadIntent(purpose, file.size, file.type);
  let put: Response;
  try {
    put = await fetchImpl(intent.uploadUrl, { method: "PUT", body: file, headers: intent.headers });
  } catch {
    throw new Error("The upload could not reach our storage. Check your connection and try again.");
  }
  if (!put.ok) throw new Error("The upload did not complete. Please try again.");
  await api.confirmUpload(intent.mediaId);
  return intent.mediaId;
}

/** Media states that will not change without someone acting. */
export const SETTLED: ReadonlySet<MediaStatus> = new Set(["APPROVED", "NEEDS_REVIEW", "REJECTED", "RESTRICTED", "DELETED"]);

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
  availability: Availability;
  availableFrom: string | null;
  booksIllustrated: number | null;
  portfolio: { id: string; caption: string | null; image: string; thumb: string }[];
}
