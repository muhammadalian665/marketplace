import { createHash, randomBytes } from "node:crypto";
import type { TokenFactory } from "../application/ports.js";
import type { IssuedToken } from "../domain/tokens.js";

export class CryptoTokenFactory implements TokenFactory {
  issue(ttlMs: number, now: Date): IssuedToken {
    const raw = randomBytes(32).toString("base64url");
    return { raw, hash: this.hashOf(raw), expiresAt: new Date(now.getTime() + ttlMs) };
  }

  hashOf(raw: string): string {
    return createHash("sha256").update(raw).digest("hex");
  }
}
