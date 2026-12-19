import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, S3ObjectStorage, storageConfigFrom, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { AccountDeletion } from "../application/deletion.js";
import { DataExports } from "../application/data-export.js";
import { exportFiles } from "./export-files.js";
import { PrismaExportStore } from "./prisma-export-store.js";
import { ACCOUNT_DELETION, DATA_EXPORTS, PrivacyController } from "../interface/privacy.controller.js";
import { PrismaDeletionStore } from "./prisma-deletion-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [PrivacyController],
  providers: [
    { provide: ACCOUNT_DELETION, inject: [PRISMA, CLOCK], useFactory: (db: PrismaClient, clock: Clock) => new AccountDeletion(new PrismaDeletionStore(db), clock) },
    {
      provide: DATA_EXPORTS,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new DataExports(new PrismaExportStore(db), exportFiles(new S3ObjectStorage(storageConfigFrom(config))), clock),
    },
  ],
})
export class PrivacyModule {}
