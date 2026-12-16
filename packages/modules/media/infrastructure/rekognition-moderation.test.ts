import { describe, expect, it } from "vitest";
import { verdictFromLabels } from "./rekognition-moderation.js";

const t = { rejectConfidence: 90, reviewConfidence: 50 };

describe("verdictFromLabels (ADR-012 thresholds)", () => {
  it("is SAFE with no labels or only low-confidence labels", () => {
    expect(verdictFromLabels([], t).verdict).toBe("SAFE");
    expect(verdictFromLabels([{ Name: "Suggestive", Confidence: 30 }], t).verdict).toBe("SAFE");
  });
  it("routes uncertain results to admin review (D-36)", () => {
    expect(verdictFromLabels([{ Name: "Violence", ParentName: "", Confidence: 72 }], t).verdict).toBe("UNCERTAIN");
  });
  it("prohibits high-confidence labels and keeps the labels for review", () => {
    const r = verdictFromLabels([{ Name: "Explicit Nudity", Confidence: 97.5 }, { Name: "Nudity", ParentName: "Explicit Nudity", Confidence: 91 }], t);
    expect(r.verdict).toBe("PROHIBITED");
    expect(r.labels[1]).toEqual({ name: "Nudity", parent: "Explicit Nudity", confidence: 91 });
  });
  it("never reports suspected CSAM, which needs a different provider (D-38, LEGAL-02)", () => {
    expect(verdictFromLabels([{ Name: "Explicit Nudity", Confidence: 100 }], t).verdict).not.toBe("SUSPECTED_CSAM");
  });
});
