import { Controller, Get, Header, Inject, Param } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { PublicIllustrators } from "../application/public-illustrators.js";

export const PUBLIC_ILLUSTRATORS = Symbol.for("ibm.profiles.PublicIllustrators");

/** GET /illustrators/{id}: public, cacheable for 60 s (SAD 20, SDD 5.2). */
@Controller("illustrators")
export class IllustratorsController {
  constructor(@Inject(PUBLIC_ILLUSTRATORS) private readonly illustrators: PublicIllustrators) {}

  @Get(":id")
  @Header("cache-control", "public, max-age=60")
  get(@Param("id") id: string) {
    return this.illustrators.get(parseInput(z.string().uuid(), id));
  }
}
