import { Inject, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, S3ObjectStorage, storageConfigFrom, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Conversations } from "../application/conversations.js";
import { ATTACHMENT_STORAGE, CONVERSATION_STREAM, CONVERSATIONS, MessagingController } from "../interface/messaging.controller.js";
import { ConversationStream } from "./conversation-stream.js";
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
    { provide: ATTACHMENT_STORAGE, inject: [CONFIG], useFactory: (config: AppConfig) => new S3ObjectStorage(storageConfigFrom(config)) },
    {
      provide: CONVERSATION_STREAM,
      inject: [PRISMA, CONFIG],
      useFactory: (db: PrismaClient, config: AppConfig) => new ConversationStream(db, config.DATABASE_URL),
    },
  ],
  exports: [CONVERSATIONS],
})
export class MessagingModule implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(CONVERSATION_STREAM) private readonly stream: ConversationStream) {}

  onModuleInit(): Promise<void> {
    return this.stream.start();
  }

  onModuleDestroy(): Promise<void> {
    return this.stream.stop();
  }
}
