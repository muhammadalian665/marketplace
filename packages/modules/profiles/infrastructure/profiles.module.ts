import { ReviewQueue } from "../application/review-queue.js";
import { REVIEW_QUEUE, ReviewQueueController } from "../interface/review-queue.controller.js";
import { PrismaReviewQueue } from "./prisma-review-queue.js";
import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, latestFxSnapshot, PRISMA, writeOutbox } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { AdministrationModule, REFERENCE_DATA, type ReferenceData } from "../../administration/index.js";
import { IdentityModule, PrismaIdentityStore, PublicAccounts } from "../../identity/index.js";
import { PublicIllustrators } from "../application/public-illustrators.js";
import { IllustratorsController, PUBLIC_ILLUSTRATORS } from "../interface/illustrators.controller.js";
import { MEDIA_CATALOG, MediaModule, type MediaCatalog } from "../../media/index.js";
import { Portfolio } from "../application/portfolio.js";
import { PORTFOLIO, PortfolioController } from "../interface/portfolio.controller.js";
import { IllustratorProfiles } from "../application/illustrator-profiles.js";
import { ILLUSTRATOR_PROFILES, IllustratorProfileController } from "../interface/illustrator-profile.controller.js";
import { AuthorProfiles } from "../application/author-profiles.js";
import { AUTHOR_PROFILES, AuthorProfileController } from "../interface/author-profile.controller.js";
import { PrismaProfilesStore } from "./prisma-profiles-store.js";

@Module({
  imports: [IdentityModule, AdministrationModule, MediaModule],
  controllers: [AuthorProfileController, IllustratorProfileController, PortfolioController, IllustratorsController, ReviewQueueController],
  providers: [
    {
      provide: REVIEW_QUEUE,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new ReviewQueue(new PrismaReviewQueue(db), clock),
    },
    {
      provide: AUTHOR_PROFILES,
      inject: [PRISMA, MEDIA_CATALOG],
      useFactory: (db: PrismaClient, media: MediaCatalog) => new AuthorProfiles(new PrismaProfilesStore(db), media),
    },
    {
      provide: ILLUSTRATOR_PROFILES,
      inject: [PRISMA, REFERENCE_DATA, MEDIA_CATALOG],
      useFactory: (db: PrismaClient, ref: ReferenceData, media: MediaCatalog) =>
        new IllustratorProfiles(new PrismaProfilesStore(db), ref, new Portfolio(new PrismaProfilesStore(db), media), (e) =>
          db.$transaction((tx) => writeOutbox(tx, [{ ...e, aggregateType: "illustrator-profile" }])).then(() => undefined)),
    },
    {
      provide: PORTFOLIO,
      inject: [PRISMA, MEDIA_CATALOG],
      useFactory: (db: PrismaClient, media: MediaCatalog) => new Portfolio(new PrismaProfilesStore(db), media),
    },
    {
      provide: PUBLIC_ILLUSTRATORS,
      inject: [PRISMA, MEDIA_CATALOG, REFERENCE_DATA, CLOCK],
      useFactory: (db: PrismaClient, media: MediaCatalog, ref: ReferenceData, clock: Clock) =>
        new PublicIllustrators(new PrismaProfilesStore(db), new Portfolio(new PrismaProfilesStore(db), media), new PublicAccounts(new PrismaIdentityStore(db)), ref, () => latestFxSnapshot(db), clock),
    },
  ],
  exports: [PORTFOLIO, AUTHOR_PROFILES, ILLUSTRATOR_PROFILES],
})
export class ProfilesModule {}
