import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Controller, Get, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { IllegalTransitionError, RateLimitedError } from "@ibm/shared";
import { ProblemFilter, ValidationProblem } from "./problem.filter.js";

@Controller("t")
class ThrowingController {
  @Get("domain") domain() { throw new IllegalTransitionError("Candidacy", "WITHDRAWN_BY_ILLUSTRATOR", "be selected"); }
  @Post("validation") validation() { throw new ValidationProblem([{ field: "title", message: "Required" }]); }
  @Get("limited") limited() { throw new RateLimitedError(120); }
  @Get("crash") crash() { throw new Error("secret internal detail"); }
}
@Module({ controllers: [ThrowingController] })
class TestModule {}

describe("ProblemFilter", () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(TestModule, new FastifyAdapter(), { logger: false });
    app.useGlobalFilters(new ProblemFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(() => app.close());

  it("maps an illegal transition to 409 problem+json (SDD 5.1 example)", async () => {
    const res = await app.inject({ method: "GET", url: "/t/domain" });
    expect(res.statusCode).toBe(409);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.json()).toMatchObject({
      type: "https://api.illustratedmarketplace.example/problems/illegal-transition",
      status: 409,
      detail: "Candidacy is WITHDRAWN_BY_ILLUSTRATOR and cannot be selected.",
    });
    expect(res.json().correlationId).toBeTruthy();
  });

  it("returns 422 with field errors", async () => {
    const res = await app.inject({ method: "POST", url: "/t/validation" });
    expect(res.statusCode).toBe(422);
    expect(res.json().errors).toEqual([{ field: "title", message: "Required" }]);
  });

  it("returns 429 with Retry-After", async () => {
    const res = await app.inject({ method: "GET", url: "/t/limited" });
    expect(res.statusCode).toBe(429);
    expect(res.headers["retry-after"]).toBe("120");
  });

  it("hides internal error details", async () => {
    const res = await app.inject({ method: "GET", url: "/t/crash" });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain("secret internal detail");
  });

  it("returns 404 problems for unknown routes", async () => {
    const res = await app.inject({ method: "GET", url: "/nope" });
    expect(res.statusCode).toBe(404);
    expect(res.json().type).toContain("/problems/not-found");
  });
});
