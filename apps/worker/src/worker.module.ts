import { Inject, Logger, Module, type DynamicModule, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig, OutboxHandler } from "@ibm/platform";
import { OutboxRelayLoop } from "./outbox-relay.loop.js";
import { CONFIG, OUTBOX_HANDLERS, PRISMA } from "./tokens.js";

class OutboxRelayService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger("OutboxRelay");
  private readonly loop: OutboxRelayLoop;

  constructor(
    @Inject(PRISMA) db: PrismaClient,
    @Inject(CONFIG) config: AppConfig,
    @Inject(OUTBOX_HANDLERS) handlers: OutboxHandler[],
  ) {
    this.loop = new OutboxRelayLoop(db, config.DATABASE_URL, handlers, 5_000, (e) =>
      this.logger.error(e instanceof Error ? e.message : "relay error"),
    );
  }

  onApplicationBootstrap(): Promise<void> {
    return this.loop.start();
  }

  onApplicationShutdown(): Promise<void> {
    return this.loop.stop();
  }
}

@Module({})
export class WorkerModule {
  static register(deps: { config: AppConfig; db: PrismaClient; outboxHandlers: OutboxHandler[] }): DynamicModule {
    return {
      module: WorkerModule,
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: PRISMA, useValue: deps.db },
        { provide: OUTBOX_HANDLERS, useValue: deps.outboxHandlers },
        OutboxRelayService,
      ],
      global: true,
    };
  }
}
