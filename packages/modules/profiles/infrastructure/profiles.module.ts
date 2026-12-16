import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "@ibm/platform";
import { IdentityModule } from "../../identity/index.js";
import { AuthorProfiles } from "../application/author-profiles.js";
import { AUTHOR_PROFILES, AuthorProfileController } from "../interface/author-profile.controller.js";
import { PrismaProfilesStore } from "./prisma-profiles-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [AuthorProfileController],
  providers: [
    { provide: AUTHOR_PROFILES, inject: [PRISMA], useFactory: (db: PrismaClient) => new AuthorProfiles(new PrismaProfilesStore(db)) },
  ],
})
export class ProfilesModule {}
