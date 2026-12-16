import { randomBytes } from "node:crypto";

let lastMs = -1;
let counter = 0;

/**
 * UUID version 7: time-ordered, index-friendly, not guessable (SAD section 18).
 * Monotonic within a process (RFC 9562, method 1): IDs created in the same
 * millisecond use a 12-bit counter in rand_a, so creation order equals sort order.
 * This matters for outbox events written in one transaction.
 */
export function uuidv7(now: number = Date.now()): string {
  let ms = now;
  if (ms <= lastMs) {
    ms = lastMs;
    counter++;
    if (counter > 0xfff) {
      ms = lastMs + 1;
      counter = 0;
    }
  } else {
    counter = randomBytes(2).readUInt16BE(0) & 0x7ff; // random start, leaves headroom
  }
  lastMs = ms;

  const b = randomBytes(16);
  const ts = BigInt(ms);
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = 0x70 | ((counter >> 8) & 0x0f);
  b[7] = counter & 0xff;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
