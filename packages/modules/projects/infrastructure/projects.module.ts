import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { AdministrationModule, REFERENCE_DATA, type ReferenceData } from "../../administration/index.js";
import { IdentityModule, PrismaIdentityStore, PublicAccounts } from "../../identity/index.js";
import { AUTHOR_PROFILES, AuthorProfiles, ILLUSTRATOR_PROFILES, IllustratorProfiles, ProfilesModule } from "../../profiles/index.js";
import { ProjectDiscovery } from "../application/discovery.js";
import { ProjectLookup } from "../application/project-lookup.js";
import { Projects } from "../application/projects.js";
import { PROJECT_DISCOVERY, PROJECTS, ProjectsController } from "../interface/projects.controller.js";

export const PROJECT_LOOKUP = Symbol.for("ibm.projects.ProjectLookup");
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
    {
      provide: PROJECT_DISCOVERY,
      inject: [PRISMA, ILLUSTRATOR_PROFILES, CLOCK],
      useFactory: (db: PrismaClient, illustrators: IllustratorProfiles, clock: Clock) =>
        new ProjectDiscovery(
          new PrismaProjectsStore(db),
          { isApproved: async (userId) => (await illustrators.get(userId)).reviewStatus === "APPROVED" },
          new PublicAccounts(new PrismaIdentityStore(db)),
          clock,
        ),
    },
    { provide: PROJECT_LOOKUP, inject: [PRISMA], useFactory: (db: PrismaClient) => new ProjectLookup(new PrismaProjectsStore(db)) },
  ],
  exports: [PROJECTS, PROJECT_DISCOVERY, PROJECT_LOOKUP],
})
export class ProjectsModule {}
