import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "@ibm/platform";
import { ReferenceData } from "../application/reference-data.js";
import { REFERENCE_DATA, ReferenceController } from "../interface/reference.controller.js";
import { PrismaReferenceReader } from "./prisma-reference-reader.js";

@Module({
  controllers: [ReferenceController],
  providers: [{ provide: REFERENCE_DATA, inject: [PRISMA], useFactory: (db: PrismaClient) => new ReferenceData(new PrismaReferenceReader(db)) }],
  exports: [REFERENCE_DATA],
})
export class AdministrationModule {}
