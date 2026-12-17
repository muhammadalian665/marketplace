import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Some unit tests do real work (sharp image processing, argon2); 5 s, the default, is too
    // tight when every file runs in parallel.
    testTimeout: 20_000,
  },
});
