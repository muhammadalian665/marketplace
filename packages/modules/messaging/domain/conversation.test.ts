import { describe, expect, it } from "vitest";
import { checkSend, isReadOnly, partyOf, type ConversationState } from "./conversation.js";

const base: ConversationState = {
  id: "c", candidacyId: "k", projectId: "p", authorId: "a", illustratorId: "i",
  readOnly: false, authorMayFollowUp: true, candidacyStatus: "AWAITING_RESPONSE", projectStatus: "OPEN", illustratorHasWritten: false, blocked: false,
};

describe("conversation rules", () => {
  it("knows each side and nobody else", () => {
    expect(partyOf(base, "a")).toBe("AUTHOR");
    expect(partyOf(base, "i")).toBe("ILLUSTRATOR");
    expect(partyOf(base, "x")).toBeNull();
  });

  it("blocks the author's second message to a silent invitee (D-20)", () => {
    expect(checkSend(base, "AUTHOR", "Hi").authorMayFollowUp).toBe(false);
    expect(() => checkSend({ ...base, authorMayFollowUp: false }, "AUTHOR", "Again")).toThrow(/reply/);
    expect(checkSend({ ...base, authorMayFollowUp: false }, "ILLUSTRATOR", "Hello").authorMayFollowUp).toBe(true);
    expect(checkSend({ ...base, illustratorHasWritten: true }, "AUTHOR", "Thanks").authorMayFollowUp).toBe(true);
    expect(checkSend({ ...base, candidacyStatus: "CONSIDERING", authorMayFollowUp: false }, "AUTHOR", "Hi").authorMayFollowUp).toBe(true);
  });

  it("is read-only once the candidacy ends or the project closes (D-33)", () => {
    expect(isReadOnly({ ...base, candidacyStatus: "CLOSED_BY_SELECTION" })).toBe(true);
    expect(isReadOnly({ ...base, candidacyStatus: "SELECTED", projectStatus: "CLOSED" })).toBe(true);
    expect(isReadOnly({ ...base, candidacyStatus: "SELECTED" })).toBe(false);
    expect(() => checkSend({ ...base, readOnly: true }, "ILLUSTRATOR", "x")).toThrow(/read-only/);
  });

  it("refuses messages once the illustrator blocked the author (D-21)", () => {
    expect(() => checkSend({ ...base, blocked: true }, "ILLUSTRATOR", "x")).toThrow(/can't be sent/);
  });

  it("trims and limits the body", () => {
    expect(checkSend(base, "ILLUSTRATOR", "  hi ").body).toBe("hi");
    expect(() => checkSend(base, "ILLUSTRATOR", "  ")).toThrow();
    expect(() => checkSend(base, "ILLUSTRATOR", "x".repeat(5001))).toThrow();
  });
});
