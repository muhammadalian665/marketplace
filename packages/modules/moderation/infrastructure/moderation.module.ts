import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Moderation } from "../application/moderation.js";
import { MODERATION, ModerationAdminController, ReportsController } from "../interface/moderation.controller.js";
import { PrismaModerationStore } from "./prisma-moderation-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [ReportsController, ModerationAdminController],
  providers: [{ provide: MODERATION, inject: [PRISMA, CLOCK], useFactory: (db: PrismaClient, clock: Clock) => new Moderation(new PrismaModerationStore(db), clock) }],
})
export class ModerationModule {}
