import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "@ibm/platform";
import { ReferenceData } from "../application/reference-data.js";
import { REFERENCE_DATA, ReferenceController } from "../interface/reference.controller.js";
import { PrismaReferenceReader } from "./prisma-reference-reader.js";
import { IdentityModule } from "../../identity/index.js";
import { AdminTools } from "../application/admin-tools.js";
import { Dashboard } from "../application/metrics.js";
import { ADMIN_TOOLS, AdminController, DASHBOARD } from "../interface/admin.controller.js";
import { PrismaAdminTools } from "./prisma-admin-tools.js";
import { PrismaMetricsReader } from "./prisma-metrics-reader.js";

@Module({
  imports: [IdentityModule],
  controllers: [ReferenceController, AdminController],
  providers: [
    { provide: DASHBOARD, inject: [PRISMA], useFactory: (db: PrismaClient) => new Dashboard(new PrismaMetricsReader(db)) },
    { provide: ADMIN_TOOLS, inject: [PRISMA, REFERENCE_DATA], useFactory: (db: PrismaClient, ref: ReferenceData) => new AdminTools(new PrismaAdminTools(db), () => ref.invalidate()) },{ provide: REFERENCE_DATA, inject: [PRISMA], useFactory: (db: PrismaClient) => new ReferenceData(new PrismaReferenceReader(db)) }],
  exports: [REFERENCE_DATA],
})
export class AdministrationModule {}
