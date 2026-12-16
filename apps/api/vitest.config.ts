import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration tests run in parallel against real PostgreSQL and storage, hashing passwords
    // with argon2 and processing images with sharp; 5 s (the default) is too tight under load.
    testTimeout: 20_000,
  },
});
