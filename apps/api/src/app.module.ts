import { Module, type DynamicModule } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { RateLimiter, type AppConfig } from "@ibm/platform";
import { AdministrationModule } from "@ibm/modules/administration";
import { IdentityModule } from "@ibm/modules/identity";
import { MediaModule } from "@ibm/modules/media";
import { ProfilesModule } from "@ibm/modules/profiles";
import { ProjectsModule } from "@ibm/modules/projects";
import { CandidacyModule } from "@ibm/modules/candidacy";
import { MessagingModule } from "@ibm/modules/messaging";
import { NotificationsModule } from "@ibm/modules/notifications";
import { DiscoveryModule } from "@ibm/modules/discovery";
import { ModerationModule } from "@ibm/modules/moderation";
import { PrivacyModule } from "@ibm/modules/privacy";
import { systemClock } from "@ibm/shared";
import { HealthController } from "./health.controller.js";
import { CLOCK, CONFIG, PRISMA, RATE_LIMITER } from "./tokens.js";

@Module({})
export class AppModule {
  static register(deps: { config: AppConfig; db: PrismaClient }): DynamicModule {
    return {
      module: AppModule,
      imports: [IdentityModule, AdministrationModule, ProfilesModule, MediaModule, ProjectsModule, CandidacyModule, MessagingModule, NotificationsModule, DiscoveryModule, ModerationModule, PrivacyModule],
      controllers: [HealthController],
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: PRISMA, useValue: deps.db },
        { provide: CLOCK, useValue: systemClock },
        { provide: RATE_LIMITER, useValue: new RateLimiter(deps.db) },
      ],
      exports: [CONFIG, PRISMA, CLOCK, RATE_LIMITER],
      global: true,
    };
  }
}
