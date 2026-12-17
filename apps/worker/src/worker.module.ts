import { Inject, Logger, Module, type DynamicModule, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import type { AppConfig, OutboxHandler } from "@ibm/platform";
import type PgBoss from "pg-boss";
import { createBoss, ensureSchedules } from "./jobs.js";
import { CLOCK, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { systemClock, type Clock } from "@ibm/shared";
import { LocalModeration, PrismaMediaStore, ProcessImage, RekognitionModeration, SharpImageProcessor } from "@ibm/modules/media";
import { PrismaProfilesStore, WatermarkText } from "@ibm/modules/profiles";
import { AccountSettings, PrismaIdentityStore } from "@ibm/modules/identity";
import { mediaOutboxHandler, registerMediaJobs } from "./media.jobs.js";
import { registerCandidacyJobs } from "./candidacy.jobs.js";
import { ExpireInvitations, PrismaCandidacyStore } from "@ibm/modules/candidacy";
import { OutboxRelayLoop } from "./outbox-relay.loop.js";
import { BOSS, CONFIG, EXPIRE_INVITATIONS, OUTBOX_HANDLERS, PRISMA, PROCESS_IMAGE } from "./tokens.js";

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

  constructor(
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PROCESS_IMAGE) private readonly processImage: ProcessImage,
    @Inject(EXPIRE_INVITATIONS) private readonly expireInvitations: ExpireInvitations,
  ) {
    boss.on("error", (e) => this.logger.error(e.message));
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.start();
    await ensureSchedules(this.boss);
    await registerMediaJobs(this.boss, this.processImage, (e) => this.logger.error(e instanceof Error ? e.message : "process-image failed"));
    await registerCandidacyJobs(this.boss, this.expireInvitations);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss.stop({ graceful: true, wait: true, timeout: 30_000 });
  }
}

@Module({})
export class WorkerModule {
  static register(deps: { config: AppConfig; db: PrismaClient; outboxHandlers?: OutboxHandler[] }): DynamicModule {
    const boss = createBoss(deps.config.DATABASE_URL, { worker: true });
    const c = deps.config;
    const moderation = c.MODERATION_PROVIDER === "rekognition"
      ? new RekognitionModeration(
          { region: c.AWS_REKOGNITION_REGION, accessKeyId: c.AWS_REKOGNITION_ACCESS_KEY_ID!, secretAccessKey: c.AWS_REKOGNITION_SECRET_ACCESS_KEY! },
          { rejectConfidence: c.MODERATION_REJECT_CONFIDENCE, reviewConfidence: c.MODERATION_REVIEW_CONFIDENCE },
        )
      : new LocalModeration();
    return {
      module: WorkerModule,
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: PRISMA, useValue: deps.db },
        { provide: OUTBOX_HANDLERS, useValue: [mediaOutboxHandler(boss), ...(deps.outboxHandlers ?? [])] },
        { provide: CLOCK, useValue: systemClock },
        {
          provide: PROCESS_IMAGE,
          inject: [CLOCK],
          useFactory: (clock: Clock) =>
            new ProcessImage(new PrismaMediaStore(deps.db), new S3ObjectStorage(storageConfigFrom(c)), new SharpImageProcessor(), moderation,
              new WatermarkText(new PrismaProfilesStore(deps.db), new AccountSettings(new PrismaIdentityStore(deps.db))), clock),
        },
        {
          provide: EXPIRE_INVITATIONS,
          inject: [CLOCK],
          useFactory: (clock: Clock) => new ExpireInvitations(new PrismaCandidacyStore(deps.db), clock),
        },
        { provide: BOSS, useValue: boss },
        JobQueueService,
        OutboxRelayService,
      ],
      exports: [BOSS],
      global: true,
    };
  }
}
