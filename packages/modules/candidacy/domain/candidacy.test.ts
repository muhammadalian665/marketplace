import { describe, expect, it } from "vitest";
import { IllegalTransitionError, RuleViolationError, money } from "@ibm/shared";
import { Project } from "../../projects/index.js";
import { Candidacy, invitationExpiry } from "./candidacy.js";
import { cancelSelection, closeProjectWithCandidacies, selectIllustrator } from "./selection.js";

const t0 = new Date("2026-12-16T10:00:00Z");
const later = (ms: number) => new Date(t0.getTime() + ms);
const DAY = 86_400_000;

function openProject(deadline = "2027-06-30"): Project {
  const p = Project.createDraft({
    id: "p1", authorId: "a1", visibility: "PUBLIC",
    budgetMin: money(100_000, "GBP"), budgetMax: money(300_000, "GBP"), pageCount: 32, deadline,
  });
  p.publish(t0);
  return p;
}

describe("invitation expiry (D-16)", () => {
  it("is 14 days when the deadline is far", () => {
    expect(invitationExpiry(t0, "2027-06-30")).toEqual(later(14 * DAY));
  });
  it("is the end of the deadline day when that comes first", () => {
    expect(invitationExpiry(t0, "2026-12-20")).toEqual(new Date("2026-12-21T00:00:00Z"));
  });
});

describe("AC-FR-CAND-07-01: successful selection", () => {
  it("selects A, closes B and C with prior states, closes C's invitation, matches project", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    const b = Candidacy.startByApplication("p1", "iB", t0);
    const c = Candidacy.startByInvitation("p1", "iC", "2027-06-30", t0);
    selectIllustrator(p, [a, b, c], a.state.id, later(1000));
    expect(a.state.status).toBe("SELECTED");
    expect(b.state).toMatchObject({ status: "CLOSED_BY_SELECTION", closedFromStatus: "CONSIDERING" });
    expect(c.state).toMatchObject({ status: "CLOSED_BY_SELECTION", closedFromStatus: "AWAITING_RESPONSE" });
    expect(c.latestInvitation?.status).toBe("CLOSED_BY_SELECTION");
    expect(p.state.status).toBe("MATCHED");
  });

  it("refuses a second selection on a MATCHED project (A3 of UC-07)", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    const b = Candidacy.startByApplication("p1", "iB", t0);
    selectIllustrator(p, [a, b], a.state.id, t0);
    expect(() => selectIllustrator(p, [a, b], b.state.id, t0)).toThrow(RuleViolationError);
  });

  it("refuses to select a withdrawn candidacy (409)", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    a.withdraw(t0);
    expect(() => selectIllustrator(p, [a], a.state.id, t0)).toThrow(IllegalTransitionError);
    expect(p.state.status).toBe("OPEN");
  });
});

describe("AC-FR-CAND-10-01: cancellation reopens runner-ups", () => {
  it("reopens only candidacies closed from CONSIDERING", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    const b = Candidacy.startByApplication("p1", "iB", t0);
    const c = Candidacy.startByInvitation("p1", "iC", "2027-06-30", t0);
    const sel = selectIllustrator(p, [a, b, c], a.state.id, t0);
    const reopened = cancelSelection(p, [a, b, c], sel, "AUTHOR", later(DAY));
    expect(a.state.status).toBe("SELECTION_CANCELLED");
    expect(b.state.status).toBe("CONSIDERING");
    expect(c.state.status).toBe("CLOSED_BY_SELECTION");
    expect(reopened).toEqual([b.state.id]);
    expect(p.state.status).toBe("OPEN");
    expect(sel).toMatchObject({ cancelledBy: "AUTHOR" });
  });
});

describe("AC-FR-CAND-05-01: expiry races acceptance", () => {
  it("accepting just before expiry wins; the expiry job then changes nothing", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    const expiresAt = c.pendingInvitation!.expiresAt;
    c.acceptInvitation(new Date(expiresAt.getTime() - 1000));
    expect(c.expireIfDue(new Date(expiresAt.getTime() + 1000))).toBe(false);
    expect(c.state.status).toBe("CONSIDERING");
    expect(c.latestInvitation?.status).toBe("ACCEPTED");
  });
  it("accepting after expiry is refused", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    expect(() => c.acceptInvitation(later(15 * DAY))).toThrow(IllegalTransitionError);
  });
});

describe("invitations (D-58, D-59, D-60)", () => {
  it("applying while invited accepts the invitation", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    c.applyWhileInvited(later(1000));
    expect(c.state.status).toBe("CONSIDERING");
    expect(c.latestInvitation?.status).toBe("ACCEPTED");
    expect(c.state.source).toBe("INVITATION");
  });
  it("re-invites only after expiry, as a new invitation record", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    c.expireIfDue(later(14 * DAY));
    c.reinvite("2027-06-30", later(15 * DAY));
    expect(c.state.status).toBe("AWAITING_RESPONSE");
    expect(c.state.invitations).toHaveLength(2);
  });
  it("does not re-invite after a revocation (A3)", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    c.revokeInvitation(later(1000));
    expect(c.state.status).toBe("CLOSED_WITHOUT_RESPONSE");
    expect(() => c.reinvite("2027-06-30", later(2000))).toThrow(RuleViolationError);
  });
  it("decline is final (D-30)", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    c.declineInvitation(later(1000));
    expect(() => c.acceptInvitation(later(2000))).toThrow(IllegalTransitionError);
  });
});

describe("project close and moderation", () => {
  it("closing a MATCHED project leaves SELECTED as terminal success (A4) and closes others (A2)", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    const sel = selectIllustrator(p, [a], a.state.id, t0);
    const late = Candidacy.startByInvitation("p1", "iZ", "2027-06-30", t0); // pending from before
    closeProjectWithCandidacies(p, [a, late], "COMPLETED", later(DAY));
    expect(p.state).toMatchObject({ status: "CLOSED", closeReason: "COMPLETED" });
    expect(a.state.status).toBe("SELECTED");
    expect(late.state.status).toBe("CLOSED_BY_PROJECT");
    expect(late.latestInvitation?.status).toBe("CLOSED_BY_PROJECT");
    expect(sel.cancelledAt).toBeNull();
  });
  it("an OPEN project cannot close as COMPLETED (D-77)", () => {
    expect(() => openProject().close("COMPLETED")).toThrow(IllegalTransitionError);
  });
  it("suspending a selected illustrator cancels the selection and reopens runner-ups (D-72)", () => {
    const p = openProject();
    const a = Candidacy.startByApplication("p1", "iA", t0);
    const b = Candidacy.startByApplication("p1", "iB", t0);
    const sel = selectIllustrator(p, [a, b], a.state.id, t0);
    cancelSelection(p, [a, b], sel, "MODERATION", later(DAY));
    expect(sel.cancelledBy).toBe("MODERATION");
    expect(b.state.status).toBe("CONSIDERING");
  });
  it("suspension closes active non-selected candidacies (A5)", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    expect(c.closeByModeration(later(1000))).toBe(true);
    expect(c.state.status).toBe("CLOSED_BY_MODERATION");
    expect(c.latestInvitation?.status).toBe("CLOSED_BY_MODERATION");
  });
  it("a hidden or past-deadline project accepts no new candidates (D-76, D-85)", () => {
    const p = openProject("2026-12-20");
    expect(p.acceptsNewCandidates(t0)).toBe(true);
    expect(p.acceptsNewCandidates(new Date("2026-12-21T00:00:01Z"))).toBe(false);
    p.hide();
    expect(p.acceptsNewCandidates(t0)).toBe(false);
  });
});

describe("transition history", () => {
  it("records every transition with actor", () => {
    const c = Candidacy.startByInvitation("p1", "i1", "2027-06-30", t0);
    c.acceptInvitation(later(1000));
    c.withdraw(later(2000));
    expect(c.pullTransitions().map((t) => [t.from, t.to, t.actor])).toEqual([
      [null, "AWAITING_RESPONSE", "AUTHOR"],
      ["AWAITING_RESPONSE", "CONSIDERING", "ILLUSTRATOR"],
      ["CONSIDERING", "WITHDRAWN_BY_ILLUSTRATOR", "ILLUSTRATOR"],
    ]);
  });
});
