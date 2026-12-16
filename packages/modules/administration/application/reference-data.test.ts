import { describe, expect, it } from "vitest";
import { ValidationError } from "@ibm/shared";
import { ReferenceData, type ReferenceDataReader } from "./reference-data.js";

describe("ReferenceData", () => {
  let calls = 0;
  const reader: ReferenceDataReader = { listActive: async () => (calls++, [{ id: "s1", slug: "watercolour", name: "Watercolour" }]) };

  it("caches for a minute", async () => {
    let t = 0;
    const ref = new ReferenceData(reader, () => t);
    await ref.list("styles");
    await ref.list("styles");
    t = 61_000;
    await ref.list("styles");
    expect(calls).toBe(2);
  });

  it("rejects unknown IDs with a 422 naming the field", async () => {
    const ref = new ReferenceData(reader);
    await expect(ref.assertActive("styles", ["s1"])).resolves.toBeUndefined();
    await expect(ref.assertActive("styles", ["s1", "nope"], "styleIds")).rejects.toThrow(ValidationError);
  });
});
