import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Conversations } from "../application/conversations.js";
import { CONVERSATIONS, MessagingController } from "../interface/messaging.controller.js";
import { PrismaMessagingStore } from "./prisma-messaging-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [MessagingController],
  providers: [
    {
      provide: CONVERSATIONS,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new Conversations(new PrismaMessagingStore(db), clock),
    },
  ],
  exports: [CONVERSATIONS],
})
export class MessagingModule {}
