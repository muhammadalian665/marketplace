import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "@ibm/platform";
import { AdministrationModule, REFERENCE_DATA, type ReferenceData } from "../../administration/index.js";
import { IdentityModule } from "../../identity/index.js";
import { IllustratorProfiles } from "../application/illustrator-profiles.js";
import { ILLUSTRATOR_PROFILES, IllustratorProfileController } from "../interface/illustrator-profile.controller.js";
import { AuthorProfiles } from "../application/author-profiles.js";
import { AUTHOR_PROFILES, AuthorProfileController } from "../interface/author-profile.controller.js";
import { PrismaProfilesStore } from "./prisma-profiles-store.js";

@Module({
  imports: [IdentityModule, AdministrationModule],
  controllers: [AuthorProfileController, IllustratorProfileController],
  providers: [
    { provide: AUTHOR_PROFILES, inject: [PRISMA], useFactory: (db: PrismaClient) => new AuthorProfiles(new PrismaProfilesStore(db)) },
    {
      provide: ILLUSTRATOR_PROFILES,
      inject: [PRISMA, REFERENCE_DATA],
      useFactory: (db: PrismaClient, ref: ReferenceData) => new IllustratorProfiles(new PrismaProfilesStore(db), ref),
    },
  ],
})
export class ProfilesModule {}
