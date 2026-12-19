import { RuleViolationError, ValidationError } from "@ibm/shared";

export const MESSAGE_MAX_LENGTH = 5000;
/** D-37: at most 3 screened images per message. */
export const MAX_ATTACHMENTS = 3;

/** Candidacy states whose conversation stays open (D-33, FR-MSG-05). */
const OPEN_CANDIDACY_STATES = new Set(["AWAITING_RESPONSE", "CONSIDERING", "SELECTED"]);

export type Party = "AUTHOR" | "ILLUSTRATOR";

export interface ConversationState {
  id: string;
  candidacyId: string;
  projectId: string;
  authorId: string;
  illustratorId: string;
  /** Set by moderation or a closed project; candidacy states are read live. */
  readOnly: boolean;
  authorMayFollowUp: boolean;
  candidacyStatus: string;
  projectStatus: string;
  /** The illustrator has written at least once; that lifts the follow-up block for good (D-20). */
  illustratorHasWritten: boolean;
  /** The illustrator blocked the author (D-21). */
  blocked: boolean;
}

/** The caller's side of the conversation, or null when they are not a participant. */
export function partyOf(c: ConversationState, userId: string): Party | null {
  if (c.authorId === userId) return "AUTHOR";
  if (c.illustratorId === userId) return "ILLUSTRATOR";
  return null;
}

/** Messages are kept; a conversation is read-only once its candidacy ends or the project closes (D-33, FR-MSG-05). */
export function isReadOnly(c: ConversationState): boolean {
  return c.readOnly || c.projectStatus === "CLOSED" || !OPEN_CANDIDACY_STATES.has(c.candidacyStatus);
}

/**
 * Checks a message before it is sent and returns the follow-up flag after it (FR-MSG-02, FR-MSG-03, D-20):
 * an author who has written to an invitee may not write again until the illustrator replies, accepts or applies.
 */
export function checkSend(c: ConversationState, party: Party, body: string, attachments = 0): { body: string; authorMayFollowUp: boolean } {
  const text = body.trim();
  if (attachments > MAX_ATTACHMENTS) throw new ValidationError([{ field: "attachmentIds", message: `Attach at most ${MAX_ATTACHMENTS} images.` }]);
  if (text.length === 0 && attachments === 0) throw new ValidationError([{ field: "body", message: "Write a message first." }]);
  if (text.length > MESSAGE_MAX_LENGTH) throw new ValidationError([{ field: "body", message: `Keep messages under ${MESSAGE_MAX_LENGTH} characters.` }]);
  if (isReadOnly(c)) throw new RuleViolationError("D-33", "This conversation is read-only.");
  if (c.blocked) throw new RuleViolationError("D-21", "Messages can't be sent in this conversation.");
  const awaiting = c.candidacyStatus === "AWAITING_RESPONSE";
  if (party === "AUTHOR") {
    if (awaiting && !c.authorMayFollowUp) {
      throw new RuleViolationError("D-20", "The illustrator must reply to your invitation before you can send another message.");
    }
    return { body: text, authorMayFollowUp: !awaiting || c.illustratorHasWritten };
  }
  return { body: text, authorMayFollowUp: true };
}
