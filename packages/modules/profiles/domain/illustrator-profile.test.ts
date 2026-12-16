import { describe, expect, it } from "vitest";
import { IllegalTransitionError, money, RuleViolationError } from "@ibm/shared";
import { IllustratorProfile } from "./illustrator-profile.js";

function complete(): IllustratorProfile {
  const p = IllustratorProfile.create("u1");
  p.edit({
    bio: "Watercolour picture books.", country: "PK", styleIds: ["s1"], genreIds: ["g1"], ageGroupIds: ["a1"],
    priceMin32: money(200_000, "GBP"), priceMax32: money(400_000, "GBP"),
  });
  return p;
}

describe("IllustratorProfile", () => {
  it("lists what is missing, including fewer than 6 approved images (BRULE-01, D-87)", () => {
    expect(IllustratorProfile.create("u1").missingForSubmission(0)).toEqual(["bio", "country", "styles", "genres", "ageGroups", "price", "portfolio"]);
    expect(complete().missingForSubmission(5)).toEqual(["portfolio"]);
    expect(() => complete().submitForReview(5)).toThrow(RuleViolationError);
  });

  it("goes DRAFT -> PENDING_REVIEW -> REJECTED with reason -> resubmit -> APPROVED (D-08)", () => {
    const p = complete();
    p.submitForReview(6);
    expect(() => p.reject("  ")).toThrow(RuleViolationError);
    p.reject("Portfolio images are too small.");
    expect(p.state).toMatchObject({ reviewStatus: "REJECTED", rejectionReason: "Portfolio images are too small." });
    p.submitForReview(6);
    p.approve();
    expect(p.state).toMatchObject({ reviewStatus: "APPROVED", rejectionReason: null });
    expect(() => p.submitForReview(6)).toThrow(IllegalTransitionError);
  });

  it("keeps visibility separate from review status (D-07)", () => {
    const p = complete();
    p.submitForReview(6);
    p.approve();
    expect(p.isPubliclyListable(6)).toBe(true);
    p.edit({ visibility: "HIDDEN" });
    expect(p.state.reviewStatus).toBe("APPROVED");
    expect(p.isPubliclyListable(6)).toBe(false);
    expect(p.canTakePartInCandidacy()).toBe(false);
  });

  it("validates price ranges and currencies (D-44)", () => {
    const p = complete();
    expect(() => p.edit({ priceMin32: money(500_000, "GBP") })).toThrow(RuleViolationError);
    expect(() => p.edit({ priceMax32: money(500_000, "USD") })).toThrow(RuleViolationError);
    expect(() => p.edit({ perSpreadRate: money(10_000, "EUR") })).toThrow(RuleViolationError);
    expect(() => p.edit({ priceMin32: null })).toThrow(RuleViolationError);
  });

  it("an unapproved profile is not listable even when visible", () => {
    expect(complete().isPubliclyListable(20)).toBe(false);
  });
});
