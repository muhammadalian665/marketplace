import { Inject, Logger, Module, type DynamicModule, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig, OutboxHandler } from "@ibm/platform";
import type PgBoss from "pg-boss";
import { createBoss, ensureSchedules } from "./jobs.js";
import { OutboxRelayLoop } from "./outbox-relay.loop.js";
import { BOSS, CONFIG, OUTBOX_HANDLERS, PRISMA } from "./tokens.js";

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

/** pg-boss lifecycle: start, register schedules, stop gracefully (SAD section 21). */
class JobQueueService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger("JobQueue");

  constructor(@Inject(BOSS) private readonly boss: PgBoss) {
    boss.on("error", (e) => this.logger.error(e.message));
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.start();
    await ensureSchedules(this.boss);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss.stop({ graceful: true, wait: true, timeout: 30_000 });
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
        { provide: BOSS, useValue: createBoss(deps.config.DATABASE_URL, { worker: true }) },
        JobQueueService,
        OutboxRelayService,
      ],
      exports: [BOSS],
      global: true,
    };
  }
}
