import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig } from "@ibm/platform";
import { AppModule } from "./app.module.js";

/** Builds the API application; shared by main.ts and the tests. */
export async function createApp(deps: { config: AppConfig; db: PrismaClient }): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(deps),
    new FastifyAdapter({ trustProxy: true, bodyLimit: 256 * 1024 }),
    { logger: deps.config.APP_ENV === "test" ? false : ["error", "warn", "log"] },
  );
  app.setGlobalPrefix("api/v1", { exclude: ["healthz", "readyz"] });
  app.enableShutdownHooks();
  return app;
}
