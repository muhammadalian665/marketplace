import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, S3ObjectStorage, storageConfigFrom, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule } from "../../identity/index.js";
import { Uploads } from "../application/uploads.js";
import { MediaCatalog } from "../application/media-catalog.js";
import { MediaController, UPLOADS } from "../interface/media.controller.js";
import { MEDIA_REVIEW, MediaReviewController } from "../interface/media-review.controller.js";
import { ProcessImage } from "../application/process-image.js";
import { MediaReview, PrismaWatermarkLookup } from "./media-review.js";
import { SharpImageProcessor } from "./sharp-image-processor.js";

export const MEDIA_CATALOG = Symbol.for("ibm.media.MediaCatalog");
import { PrismaMediaStore } from "./prisma-media-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [MediaController, MediaReviewController],
  providers: [
    {
      provide: UPLOADS,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new Uploads(new PrismaMediaStore(db), new S3ObjectStorage(storageConfigFrom(config)), clock),
    },
    {
      provide: MEDIA_CATALOG,
      inject: [PRISMA, CONFIG],
      useFactory: (db: PrismaClient, config: AppConfig) => new MediaCatalog(new PrismaMediaStore(db), new S3ObjectStorage(storageConfigFrom(config))),
    },
    {
      provide: MEDIA_REVIEW,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) => {
        const storage = new S3ObjectStorage(storageConfigFrom(config));
        // Review never screens again: a person has already looked at the image.
        const noScreening = { screen: () => Promise.reject(new Error("not used during review")) };
        const process = new ProcessImage(new PrismaMediaStore(db), storage, new SharpImageProcessor(), noScreening, new PrismaWatermarkLookup(db), clock);
        return new MediaReview(db, storage, process);
      },
    },
  ],
  exports: [MEDIA_CATALOG],
})
export class MediaModule {}
