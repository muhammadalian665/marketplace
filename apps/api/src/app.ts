import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig } from "@ibm/platform";
import { uuidv7 } from "@ibm/shared";
import { AppModule } from "./app.module.js";
import { ProblemFilter } from "./problem.filter.js";
import { registerSecurity } from "./security.js";

/** Builds the API application; shared by main.ts and the tests. */
export async function createApp(deps: { config: AppConfig; db: PrismaClient }): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(deps),
    new FastifyAdapter({
      // Trust only the known hops: X-Forwarded-For entries further left are client-supplied
      // and would let anyone dodge the per-IP rate limits (SAD 15).
      trustProxy: (_address: string, hop: number) => hop < deps.config.TRUST_PROXY_HOPS,
      bodyLimit: 256 * 1024,
      // Correlation ID (SAD section 21): reuse a well-formed incoming ID, otherwise create one.
      requestIdHeader: false,
      genReqId: (req: { headers: Record<string, string | string[] | undefined> }) => {
        const incoming = req.headers["x-correlation-id"];
        return typeof incoming === "string" && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : uuidv7();
      },
    }),
    { logger: deps.config.APP_ENV === "test" ? false : ["error", "warn", "log"] },
  );
  app.useGlobalFilters(new ProblemFilter());
  registerSecurity(app.getHttpAdapter().getInstance(), [deps.config.PUBLIC_WEB_URL]);
  app
    .getHttpAdapter()
    .getInstance()
    .addHook("onSend", async (req, reply) => {
      reply.header("x-correlation-id", String(req.id));
    });
  app.setGlobalPrefix("api/v1", { exclude: ["healthz", "readyz"] });
  app.enableShutdownHooks();
  return app;
}
