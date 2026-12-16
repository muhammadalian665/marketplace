import { hash, verify, Algorithm } from "@node-rs/argon2";
import type { PasswordHasher } from "../application/ports.js";

/** Argon2id with at least 19 MiB memory, 2 iterations, parallelism 1 (SAD section 14). */
const PARAMS = { algorithm: Algorithm.Argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 } as const;

export class Argon2PasswordHasher implements PasswordHasher {
  private dummy?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, PARAMS);
  }

  async verify(stored: string, password: string): Promise<boolean> {
    try {
      return await verify(stored, password);
    } catch {
      return false;
    }
  }

  async dummyVerify(password: string): Promise<void> {
    this.dummy ??= hash("not-a-real-password-for-timing", PARAMS);
    await this.verify(await this.dummy, password);
  }
}
