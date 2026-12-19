import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Notifications } from "../application/notifications.js";
import { NOTIFICATIONS, NotificationsController } from "../interface/notifications.controller.js";
import { PrismaNotificationStore } from "./prisma-notification-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [NotificationsController],
  providers: [
    { provide: NOTIFICATIONS, inject: [PRISMA, CLOCK], useFactory: (db: PrismaClient, clock: Clock) => new Notifications(new PrismaNotificationStore(db), clock) },
  ],
})
export class NotificationsModule {}
