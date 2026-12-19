/**
 * Notification matrix (SDD 10.2): who hears about which event, by email and in-app,
 * and whether the user may switch that email off (D-40).
 */
export type Party = "AUTHOR" | "ILLUSTRATOR";
export type EmailTiming = "IMMEDIATE" | "DIGEST" | "NONE";

/** Optional email categories a user can switch off; security emails have no category (D-40). */
export const PREFERENCE_CATEGORIES = ["candidacy_updates", "message_emails", "digests", "marketing"] as const;
export type PreferenceCategory = (typeof PREFERENCE_CATEGORIES)[number];

export interface Rule {
  /** Recipient side; "OTHER_PARTY" means the side that did not cause the event. */
  to: Party | "OTHER_PARTY";
  email: EmailTiming;
  inApp: boolean;
  /** null: the user cannot disable this email. */
  category: PreferenceCategory | null;
  title: (p: { projectTitle: string; otherName: string }) => string;
}

export const MATRIX: Record<string, Rule> = {
  ApplicationSubmitted: { to: "AUTHOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} applied to “${p.projectTitle}”` },
  InvitationSent: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} invited you to “${p.projectTitle}”` },
  InvitationAccepted: { to: "AUTHOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} accepted your invitation to “${p.projectTitle}”` },
  InvitationDeclined: { to: "AUTHOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} declined your invitation to “${p.projectTitle}”` },
  InvitationExpired: { to: "AUTHOR", email: "DIGEST", inApp: true, category: "digests", title: (p) => `Your invitation to ${p.otherName} for “${p.projectTitle}” expired` },
  InvitationRevoked: { to: "ILLUSTRATOR", email: "NONE", inApp: true, category: null, title: (p) => `The invitation to “${p.projectTitle}” was withdrawn` },
  IllustratorSelected: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: null, title: (p) => `You were selected for “${p.projectTitle}”` },
  CandidacyClosedBySelection: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `Another illustrator was selected for “${p.projectTitle}”` },
  CandidacyRejected: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} decided not to go ahead with you for “${p.projectTitle}”` },
  CandidacyWithdrawn: { to: "AUTHOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} withdrew from “${p.projectTitle}”` },
  SelectionCancelled: { to: "OTHER_PARTY", email: "IMMEDIATE", inApp: true, category: null, title: (p) => `The selection for “${p.projectTitle}” was cancelled` },
  CandidacyClosedByProject: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} closed “${p.projectTitle}”` },
  ProjectDeadlinePassed: { to: "AUTHOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `The deadline for “${p.projectTitle}” has passed: update it or close the project` },
  IllustratorReviewed: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: null, title: (p) => p.projectTitle },
  ProjectMaterialEdited: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: "candidacy_updates", title: (p) => `${p.otherName} changed key details of “${p.projectTitle}”` },
  CandidacyReopened: { to: "ILLUSTRATOR", email: "IMMEDIATE", inApp: true, category: null, title: (p) => `You are back in consideration for “${p.projectTitle}”` },
};

/** The side that caused the event, when the payload says so. */
export function causedBy(type: string, payload: Record<string, unknown>): Party | null {
  if (type === "SelectionCancelled") return payload.cancelledBy === "ILLUSTRATOR" ? "ILLUSTRATOR" : payload.cancelledBy === "AUTHOR" ? "AUTHOR" : null;
  return null;
}

export function recipientSide(rule: Rule, type: string, payload: Record<string, unknown>): Party | null {
  if (rule.to !== "OTHER_PARTY") return rule.to;
  const actor = causedBy(type, payload);
  return actor === "AUTHOR" ? "ILLUSTRATOR" : actor === "ILLUSTRATOR" ? "AUTHOR" : null;
}

/** Suppression (SDD 10.2): no email to inactive accounts. */
export function mayEmail(accountStatus: string): boolean {
  return accountStatus === "ACTIVE";
}
