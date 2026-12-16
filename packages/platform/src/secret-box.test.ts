import { describe, expect, it } from "vitest";
import { SecretBox } from "./secret-box.js";

describe("SecretBox", () => {
  const box = new SecretBox("x".repeat(32));
  it("round-trips and hides the plain text", () => {
    const sealed = box.seal("raw-token-123");
    expect(sealed).not.toContain("raw-token-123");
    expect(box.open(sealed)).toBe("raw-token-123");
  });
  it("uses a fresh IV each time", () => expect(box.seal("a")).not.toBe(box.seal("a")));
  it("rejects tampering and the wrong key", () => {
    const sealed = box.seal("raw-token-123");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => box.open(parts.join("."))).toThrow();
    expect(() => new SecretBox("y".repeat(32)).open(sealed)).toThrow();
  });
});
