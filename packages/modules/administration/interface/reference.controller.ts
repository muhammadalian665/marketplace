import { Controller, Get, Header, Inject } from "@nestjs/common";
import { ReferenceData } from "../application/reference-data.js";

export const REFERENCE_DATA = Symbol.for("ibm.administration.ReferenceData");

/** GET /reference/styles, /genres, /age-groups: public reference data (SDD 5.2). */
@Controller("reference")
export class ReferenceController {
  constructor(@Inject(REFERENCE_DATA) private readonly ref: ReferenceData) {}

  @Get("styles")
  @Header("cache-control", "public, max-age=60")
  async styles() {
    return { items: await this.ref.list("styles") };
  }

  @Get("genres")
  @Header("cache-control", "public, max-age=60")
  async genres() {
    return { items: await this.ref.list("genres") };
  }

  @Get("age-groups")
  @Header("cache-control", "public, max-age=60")
  async ageGroups() {
    return { items: await this.ref.list("ageGroups") };
  }
}
