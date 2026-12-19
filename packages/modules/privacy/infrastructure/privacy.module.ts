import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { AccountDeletion } from "../application/deletion.js";
import { ACCOUNT_DELETION, PrivacyController } from "../interface/privacy.controller.js";
import { PrismaDeletionStore } from "./prisma-deletion-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [PrivacyController],
  providers: [{ provide: ACCOUNT_DELETION, inject: [PRISMA, CLOCK], useFactory: (db: PrismaClient, clock: Clock) => new AccountDeletion(new PrismaDeletionStore(db), clock) }],
})
export class PrivacyModule {}
