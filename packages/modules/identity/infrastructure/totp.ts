import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SecretBox } from "@ibm/platform";
import type { MfaCrypto } from "../application/ports.js";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Invalid base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 4226 HOTP / RFC 6238 TOTP code for one time step. */
export function totpAt(key: Buffer, step: number, digits = 6, algorithm: "sha1" | "sha256" | "sha512" = "sha1"): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac(algorithm, key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return bin.toString().padStart(digits, "0");
}

const PERIOD_S = 30;
/** Accepts one step either side for clock drift. */
const WINDOW = 1;

export class TotpMfaCrypto implements MfaCrypto {
  private readonly box: SecretBox;

  constructor(sessionSecret: string, private readonly issuer = "Illustrated Book Marketplace") {
    this.box = new SecretBox(sessionSecret, "mfa-secret-v1");
  }

  newSecret(): string {
    return base32Encode(randomBytes(20));
  }

  provisioningUri(secret: string, accountName: string): string {
    const label = encodeURIComponent(`${this.issuer}:${accountName}`);
    return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(this.issuer)}&algorithm=SHA1&digits=6&period=${PERIOD_S}`;
  }

  verifyTotp(secret: string, code: string, now: Date): boolean {
    if (!/^\d{6}$/.test(code)) return false;
    const key = base32Decode(secret);
    const step = Math.floor(now.getTime() / 1000 / PERIOD_S);
    let ok = false;
    for (let d = -WINDOW; d <= WINDOW; d++) {
      ok = timingSafeEqual(Buffer.from(totpAt(key, step + d)), Buffer.from(code)) || ok;
    }
    return ok;
  }

  newRecoveryCodes(): { raw: string[]; hashes: string[] } {
    const raw = Array.from({ length: 10 }, () => {
      const s = base32Encode(randomBytes(10)).toLowerCase();
      return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
    });
    return { raw, hashes: raw.map((c) => this.hashRecoveryCode(c)) };
  }

  hashRecoveryCode(code: string): string {
    return createHash("sha256").update(code.trim().toLowerCase().replace(/\s+/g, "")).digest("hex");
  }

  encryptSecret(secret: string): string {
    return this.box.seal(secret);
  }

  decryptSecret(sealed: string): string {
    return this.box.open(sealed);
  }
}
