import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA, writeOutbox } from "@ibm/platform";
import { AdministrationModule, REFERENCE_DATA, type ReferenceData } from "../../administration/index.js";
import { IdentityModule } from "../../identity/index.js";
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
  controllers: [AuthorProfileController, IllustratorProfileController, PortfolioController],
  providers: [
    { provide: AUTHOR_PROFILES, inject: [PRISMA], useFactory: (db: PrismaClient) => new AuthorProfiles(new PrismaProfilesStore(db)) },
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
  ],
  exports: [PORTFOLIO],
})
export class ProfilesModule {}
