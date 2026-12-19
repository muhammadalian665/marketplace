import { Inject, Logger, Module, type DynamicModule, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { createPrismaClient, type PrismaClient } from "@ibm/db";
import type { AppConfig, OutboxHandler } from "@ibm/platform";
import type PgBoss from "pg-boss";
import { createBoss, ensureSchedules } from "./jobs.js";
import { CLOCK, S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { systemClock, type Clock } from "@ibm/shared";
import { LocalModeration, PrismaMediaStore, ProcessImage, RekognitionModeration, SharpImageProcessor } from "@ibm/modules/media";
import { PrismaProfilesStore, WatermarkText } from "@ibm/modules/profiles";
import { AccountSettings, PrismaIdentityStore } from "@ibm/modules/identity";
import { mediaOutboxHandler, registerMediaJobs, restrictedMediaOutboxHandler } from "./media.jobs.js";
import { PrismaRestrictedMediaStore, RestrictedMediaHandler } from "@ibm/modules/moderation";
import { registerCandidacyJobs } from "./candidacy.jobs.js";
import { ExpireInvitations, PrismaCandidacyStore } from "@ibm/modules/candidacy";
import { OutboxRelayLoop } from "./outbox-relay.loop.js";
import { DailyDigest, DeliverEmail, LocalEmailSender, MessageEmailRule, NotifyOnEvent, PostmarkEmailSender, PrismaMessageEmailStore, PrismaNotificationStore } from "@ibm/modules/notifications";
import { notificationsOutboxHandler, registerNotificationJobs } from "./notifications.jobs.js";
import { DeadlineReminders, PrismaDeadlineReminderStore } from "@ibm/modules/projects";
import { registerProjectJobs } from "./projects.jobs.js";
import { AccountErasure, CandidacyDeletionEffects, DataExports, PrismaErasureStore, PrismaExportStore, PrismaRetentionStore, RetentionSweep, exportFiles, userIdHash } from "@ibm/modules/privacy";
import { Candidacies, CloseProject, PrismaSelectionUnitOfWork, Selections } from "@ibm/modules/candidacy";
import { ProjectLookup, PrismaProjectsStore } from "@ibm/modules/projects";
import { PublicAccounts } from "@ibm/modules/identity";
import { registerPrivacyJobs } from "./privacy.jobs.js";
import { registerDiscoveryJobs } from "./discovery.jobs.js";
import { ACCOUNT_ERASURE, BOSS, DATA_EXPORTS, RETENTION_SWEEP, CONFIG, DEADLINE_REMINDERS, DELIVER_EMAIL, EXPIRE_INVITATIONS, MESSAGE_EMAILS, OUTBOX_HANDLERS, PRISMA, PROCESS_IMAGE } from "./tokens.js";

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
    @Inject(DELIVER_EMAIL) private readonly deliverEmail: DeliverEmail,
    @Inject(MESSAGE_EMAILS) private readonly messageEmails: MessageEmailRule,
    @Inject(DEADLINE_REMINDERS) private readonly deadlineReminders: DeadlineReminders,
    @Inject(ACCOUNT_ERASURE) private readonly accountErasure: AccountErasure,
    @Inject(DATA_EXPORTS) private readonly dataExports: DataExports,
    @Inject(RETENTION_SWEEP) private readonly retention: RetentionSweep,
    @Inject(PRISMA) private readonly db: PrismaClient,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {
    boss.on("error", (e) => this.logger.error(e.message));
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.start();
    await ensureSchedules(this.boss);
    await registerMediaJobs(this.boss, this.processImage, (e) => this.logger.error(e instanceof Error ? e.message : "process-image failed"));
    await registerCandidacyJobs(this.boss, this.expireInvitations);
    await registerNotificationJobs(this.boss, this.deliverEmail, this.messageEmails, new DailyDigest(new PrismaNotificationStore(this.db), this.config.PUBLIC_WEB_URL));
    await registerProjectJobs(this.boss, this.deadlineReminders);
    await registerPrivacyJobs(this.boss, this.accountErasure, this.dataExports, this.retention);
    await registerDiscoveryJobs(this.boss, this.db, this.config.OXR_APP_ID);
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
    const notificationStore = new PrismaNotificationStore(deps.db);
    const messageEmails = new MessageEmailRule(new PrismaMessageEmailStore(deps.db), c.PUBLIC_WEB_URL);
    const notify = new NotifyOnEvent(notificationStore, c.PUBLIC_WEB_URL);
    const sender = c.POSTMARK_TOKEN ? new PostmarkEmailSender(c.POSTMARK_TOKEN, c.EMAIL_FROM) : new LocalEmailSender();
    return {
      module: WorkerModule,
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: PRISMA, useValue: deps.db },
        { provide: OUTBOX_HANDLERS, useValue: [mediaOutboxHandler(boss), restrictedMediaOutboxHandler(new RestrictedMediaHandler(new PrismaRestrictedMediaStore(deps.db), systemClock)), notificationsOutboxHandler(boss, notify, messageEmails), ...(deps.outboxHandlers ?? [])] },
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
        { provide: DELIVER_EMAIL, inject: [CLOCK], useFactory: (clock: Clock) => new DeliverEmail(notificationStore, sender, clock) },
        { provide: MESSAGE_EMAILS, useValue: messageEmails },
        { provide: DEADLINE_REMINDERS, useValue: new DeadlineReminders(new PrismaDeadlineReminderStore(deps.db)) },
        {
          provide: ACCOUNT_ERASURE,
          inject: [CLOCK],
          useFactory: (clock: Clock) => {
            const uow = new PrismaSelectionUnitOfWork(deps.db);
            const candidacyStore = new PrismaCandidacyStore(deps.db);
            // Deletion only withdraws or declines, so approval never matters here.
            const candidacies = new Candidacies(candidacyStore, new ProjectLookup(new PrismaProjectsStore(deps.db)), { isApproved: async () => true }, new PublicAccounts(new PrismaIdentityStore(deps.db)), clock);
            const effects = new CandidacyDeletionEffects(new CloseProject(uow, clock), new Selections(candidacyStore, uow, clock), candidacies);
            const storage = new S3ObjectStorage(storageConfigFrom(c));
            return new AccountErasure(new PrismaErasureStore(deps.db), effects, {
              delete: (b, k) => storage.delete(b as never, k),
              mirrorDeletionLog: (userId) => storage.put("restricted", `deletion-log/${userIdHash(userId)}`, Buffer.from(new Date().toISOString()), "text/plain"),
            }, clock);
          },
        },
        {
          provide: DATA_EXPORTS,
          inject: [CLOCK],
          useFactory: (clock: Clock) => new DataExports(new PrismaExportStore(deps.db), exportFiles(new S3ObjectStorage(storageConfigFrom(c))), clock),
        },
        {
          provide: RETENTION_SWEEP,
          useFactory: () => {
            const storage = new S3ObjectStorage(storageConfigFrom(c));
            const migration = process.env.MIGRATION_DATABASE_URL;
            const auditDb = migration && migration !== c.DATABASE_URL ? createPrismaClient(migration) : deps.db;
            return new RetentionSweep(new PrismaRetentionStore(deps.db, auditDb), (key) => storage.delete("exports", key));
          },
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
