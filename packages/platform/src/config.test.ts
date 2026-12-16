import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const base = {
  APP_ENV: "local", PUBLIC_WEB_URL: "http://localhost:3000", API_URL: "http://localhost:4000",
  DATABASE_URL: "postgresql://app:app@localhost/m", SPACES_ENDPOINT: "http://localhost:9000",
  SPACES_KEY: "k", SPACES_SECRET: "s", PUBLIC_MEDIA_BASE_URL: "http://localhost:8333/ibm-local-public-media", SESSION_SECRET: "x".repeat(32),
};

describe("loadConfig", () => {
  it("accepts a valid local config", () => expect(loadConfig(base).APP_ENV).toBe("local"));
  it("refuses a short session secret without printing it", () => {
    expect(() => loadConfig({ ...base, SESSION_SECRET: "tooshort-secret" })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...base, SESSION_SECRET: "tooshort-secret" })).not.toThrow(/tooshort-secret/);
  });
  it("refuses the local moderation provider outside local and test (D-36)", () => {
    expect(() => loadConfig({ ...base, APP_ENV: "staging" })).toThrow(/MODERATION_PROVIDER/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", MODERATION_PROVIDER: "rekognition" })).toThrow(/AWS_REKOGNITION/);
  });
  it("requires provider credentials in production", () => {
    expect(() => loadConfig({ ...base, APP_ENV: "production" })).toThrow(/POSTMARK_TOKEN/);
  });
});
