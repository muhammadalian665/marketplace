import { Module, type DynamicModule } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig } from "@ibm/platform";
import { HealthController } from "./health.controller.js";
import { CONFIG, PRISMA } from "./tokens.js";

@Module({})
export class AppModule {
  static register(deps: { config: AppConfig; db: PrismaClient }): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController],
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: PRISMA, useValue: deps.db },
      ],
      exports: [CONFIG, PRISMA],
      global: true,
    };
  }
}
