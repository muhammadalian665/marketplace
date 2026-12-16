import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { AdministrationModule, REFERENCE_DATA, type ReferenceData } from "../../administration/index.js";
import { IdentityModule } from "../../identity/index.js";
import { AUTHOR_PROFILES, AuthorProfiles, ProfilesModule } from "../../profiles/index.js";
import { Projects } from "../application/projects.js";
import { PROJECTS, ProjectsController } from "../interface/projects.controller.js";
import { PrismaProjectsStore } from "./prisma-projects-store.js";

@Module({
  imports: [IdentityModule, AdministrationModule, ProfilesModule],
  controllers: [ProjectsController],
  providers: [
    {
      provide: PROJECTS,
      inject: [PRISMA, REFERENCE_DATA, AUTHOR_PROFILES, CLOCK],
      useFactory: (db: PrismaClient, ref: ReferenceData, authors: AuthorProfiles, clock: Clock) =>
        new Projects(new PrismaProjectsStore(db), ref, authors, clock),
    },
  ],
  exports: [PROJECTS],
})
export class ProjectsModule {}
