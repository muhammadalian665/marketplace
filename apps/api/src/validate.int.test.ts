import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { ProblemFilter } from "./problem.filter.js";

const schema = z.object({ title: z.string().trim().min(1).max(120) }).strict();

@Controller("t")
class C {
  @Post() create(@Body() body: unknown) { return parseInput(schema, body); }
}
@Module({ controllers: [C] })
class M {}

describe("parseInput + ProblemFilter", () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(M, new FastifyAdapter(), { logger: false });
    app.useGlobalFilters(new ProblemFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(() => app.close());

  it("returns 422 with field errors, including unknown fields", async () => {
    const res = await app.inject({ method: "POST", url: "/t", payload: { title: "", extra: 1 } });
    expect(res.statusCode).toBe(422);
    const fields = res.json().errors.map((e: { field: string }) => e.field);
    expect(fields).toContain("title");
    expect(fields).toContain("(body)");
  });

  it("trims and accepts valid input", async () => {
    const res = await app.inject({ method: "POST", url: "/t", payload: { title: "  Moon  " } });
    expect(res.json()).toEqual({ title: "Moon" });
  });
});
