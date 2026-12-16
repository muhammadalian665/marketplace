import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, S3ObjectStorage, storageConfigFrom, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Uploads } from "../application/uploads.js";
import { MediaController, UPLOADS } from "../interface/media.controller.js";
import { PrismaMediaStore } from "./prisma-media-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [MediaController],
  providers: [
    {
      provide: UPLOADS,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new Uploads(new PrismaMediaStore(db), new S3ObjectStorage(storageConfigFrom(config)), clock),
    },
  ],
})
export class MediaModule {}
