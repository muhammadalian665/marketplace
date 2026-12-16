import { Controller, Get, HttpCode, Inject, ServiceUnavailableException } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "./tokens.js";

/** Platform health checks (SAD section 19): liveness and readiness. */
@Controller()
export class HealthController {
  constructor(@Inject(PRISMA) private readonly db: PrismaClient) {}

  @Get("healthz")
  @HttpCode(200)
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  @Get("readyz")
  async ready(): Promise<{ status: "ok" }> {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException("Database unavailable");
    }
  }
}
