import { describe, expect, it } from "vitest";
import { scrubForLog } from "./log-scrub.js";

describe("log scrubbing (NFR-PRIV-03)", () => {
  it("keeps one line and masks emails, secrets, hashes, tokens and long quoted text", () => {
    const prisma = `\nInvalid \`tx.message.create()\` invocation:\n{ data: { body: "Here is my phone number and address in a long private message" } }`;
    expect(scrubForLog(prisma)).toBe("Invalid `tx.message.create()` invocation:");
    const s = scrubForLog('login failed for jane@example.com password=hunter2 token: abc $argon2id$v=19$m=1 "a private message body that is long enough to mask"');
    expect(s).not.toContain("jane@example.com");
    expect(s).not.toContain("hunter2");
    expect(s).not.toContain("argon2id$");
    expect(s).not.toContain("private message");
    expect(scrubForLog("session 3f9a1c7e5b2d4a8f9e0c1b2a3d4e5f6a7b8c9d0e")).toContain("[redacted]");
  });
});
