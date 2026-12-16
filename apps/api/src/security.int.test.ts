import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { registerSecurity } from "./security.js";

@Controller("t")
class EchoController {
  @Post("write") write() { return { ok: true }; }
}
@Module({ controllers: [EchoController] })
class TestModule {}

describe("security hooks", () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(TestModule, new FastifyAdapter(), { logger: false });
    registerSecurity(app.getHttpAdapter().getInstance(), ["http://localhost:3000"]);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(() => app.close());

  it("refuses a state-changing request without Origin", async () => {
    const res = await app.inject({ method: "POST", url: "/t/write" });
    expect(res.statusCode).toBe(403);
  });
  it("refuses a foreign Origin", async () => {
    const res = await app.inject({ method: "POST", url: "/t/write", headers: { origin: "https://evil.example" } });
    expect(res.statusCode).toBe(403);
  });
  it("accepts the web app Origin and sets security headers", async () => {
    const res = await app.inject({ method: "POST", url: "/t/write", headers: { origin: "http://localhost:3000" } });
    expect(res.statusCode).toBe(201);
    expect(res.headers["strict-transport-security"]).toContain("max-age=31536000");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});
