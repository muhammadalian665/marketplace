import { Global, Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, PRISMA } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { IdentityModule, PrismaIdentityStore, PublicAccounts } from "../../identity/index.js";
import { ILLUSTRATOR_PROFILES, IllustratorProfiles, ProfilesModule } from "../../profiles/index.js";
import { PROJECT_LOOKUP, PROJECT_PARTICIPANTS, ProjectLookup, ProjectsModule, type ProjectParticipants } from "../../projects/index.js";
import { Candidacies } from "../application/candidacies.js";
import { Selections } from "../application/selections.js";
import { CloseProject } from "../application/close-project.js";
import { CANDIDACIES, CLOSE_PROJECT, CandidacyController, SELECTIONS } from "../interface/candidacy.controller.js";
import { PrismaCandidacyStore } from "./prisma-candidacy-store.js";
import { PrismaSelectionUnitOfWork } from "./prisma-selection-uow.js";

/** Global so the Projects module can use PROJECT_PARTICIPANTS without importing Candidacy. */
@Global()
@Module({
  imports: [IdentityModule, ProfilesModule, ProjectsModule],
  controllers: [CandidacyController],
  providers: [
    {
      provide: CANDIDACIES,
      inject: [PRISMA, PROJECT_LOOKUP, ILLUSTRATOR_PROFILES, CLOCK],
      useFactory: (db: PrismaClient, projects: ProjectLookup, illustrators: IllustratorProfiles, clock: Clock) =>
        new Candidacies(
          new PrismaCandidacyStore(db),
          projects,
          { isApproved: async (userId) => (await illustrators.get(userId)).reviewStatus === "APPROVED" },
          new PublicAccounts(new PrismaIdentityStore(db)),
          clock,
        ),
    },
    {
      provide: SELECTIONS,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new Selections(new PrismaCandidacyStore(db), new PrismaSelectionUnitOfWork(db), clock),
    },
    {
      provide: CLOSE_PROJECT,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new CloseProject(new PrismaSelectionUnitOfWork(db), clock),
    },
    {
      provide: PROJECT_PARTICIPANTS,
      inject: [PRISMA],
      useFactory: (db: PrismaClient): ProjectParticipants => ({
        isParticipant: async (projectId, illustratorId) =>
          (await db.candidacy.count({ where: { projectId, illustratorId, status: { in: ["AWAITING_RESPONSE", "CONSIDERING", "SELECTED"] } } })) > 0,
      }),
    },
  ],
  exports: [CANDIDACIES, SELECTIONS, PROJECT_PARTICIPANTS],
})
export class CandidacyModule {}
