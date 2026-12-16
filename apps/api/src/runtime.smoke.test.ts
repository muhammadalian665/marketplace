import { spawn, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * Starts the real server with the same command as `pnpm start` (tsx), because vitest
 * transforms code differently and once hid a decorator setting that broke startup.
 */
const run = process.env.DATABASE_URL ? describe : describe.skip;

run("runtime smoke test", () => {
  it("pnpm start serves /healthz", async () => {
    const port = 4100 + Math.floor(Math.random() * 500);
    const child = spawn("pnpm", ["start"], {
      cwd: new URL("..", import.meta.url),
      env: {
        ...process.env, PORT: String(port), APP_ENV: "test", PUBLIC_WEB_URL: "http://localhost:3000", API_URL: "http://localhost:4000",
        SPACES_ENDPOINT: "http://localhost:8333", SPACES_KEY: "k", PUBLIC_MEDIA_BASE_URL: "http://localhost:8333/ibm-local-public-media", SPACES_SECRET: "s", SESSION_SECRET: "x".repeat(32),
      },
      shell: true,
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    try {
      let status = 0;
      for (let i = 0; i < 60 && status !== 200; i++) {
        await new Promise((r) => setTimeout(r, 500));
        status = await fetch(`http://localhost:${port}/healthz`).then((r) => r.status, () => 0);
      }
      expect(status, output).toBe(200);
    } finally {
      // Kill the whole tree (shell -> pnpm -> tsx -> node) before the shell goes, or the
      // server is orphaned and keeps running; on Windows this must finish synchronously.
      if (process.platform === "win32" && child.pid) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
      else child.kill();
    }
  }, 45_000);
});
