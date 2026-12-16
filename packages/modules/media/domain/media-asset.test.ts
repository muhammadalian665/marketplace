import { describe, expect, it } from "vitest";
import { IllegalTransitionError, RuleViolationError } from "@ibm/shared";
import { MediaAsset } from "./media-asset.js";

const fresh = (purpose: "PORTFOLIO" | "ATTACHMENT" = "PORTFOLIO") => MediaAsset.requested("m1", "u1", purpose, 1_000_000, "image/png");

describe("MediaAsset", () => {
  it("refuses SVG, documents and oversize requests (D-34, D-37)", () => {
    expect(() => MediaAsset.requested("m", "u", "PORTFOLIO", 1000, "image/svg+xml")).toThrow(RuleViolationError);
    expect(() => MediaAsset.requested("m", "u", "PORTFOLIO", 1000, "application/pdf")).toThrow(RuleViolationError);
    expect(() => MediaAsset.requested("m", "u", "PORTFOLIO", 8 * 1024 * 1024 + 1, "image/jpeg")).toThrow(RuleViolationError);
    expect(() => MediaAsset.requested("m", "u", "ATTACHMENT", 6 * 1024 * 1024, "image/jpeg")).toThrow(RuleViolationError);
  });

  it("goes PENDING_UPLOAD -> PENDING_SCAN -> APPROVED and only then is servable", () => {
    const m = fresh();
    m.confirmUploaded();
    expect(m.isServable).toBe(false);
    expect(m.verified({ type: "image/png", width: 3000, height: 2000, bytes: 1_000_000 })).toBe(true);
    m.screened("SAFE");
    expect(m.isServable).toBe(true);
  });

  it("rejects files whose real content or dimensions fail verification", () => {
    const disguised = fresh();
    disguised.confirmUploaded();
    expect(disguised.verified({ type: "image/gif", width: 10, height: 10, bytes: 100 })).toBe(false);
    expect(disguised.state.status).toBe("REJECTED");
    const huge = fresh();
    huge.confirmUploaded();
    expect(huge.verified({ type: "image/png", width: 6001, height: 10, bytes: 100 })).toBe(false);
  });

  it.each([
    ["UNCERTAIN", "NEEDS_REVIEW"], ["PROHIBITED", "REJECTED"], ["SUSPECTED_CSAM", "RESTRICTED"],
  ] as const)("maps screening %s to %s (D-36, D-38)", (verdict, status) => {
    const m = fresh();
    m.confirmUploaded();
    m.verified({ type: "image/png", width: 10, height: 10, bytes: 100 });
    m.screened(verdict);
    expect(m.state.status).toBe(status);
    expect(m.isServable).toBe(false);
  });

  it("an owner cannot delete a restricted image; others can be deleted", () => {
    const m = fresh();
    m.confirmUploaded();
    m.verified({ type: "image/png", width: 10, height: 10, bytes: 100 });
    m.screened("SUSPECTED_CSAM");
    expect(() => m.delete()).toThrow(IllegalTransitionError);
    const ok = fresh();
    ok.delete();
    expect(ok.state.status).toBe("DELETED");
  });
});
