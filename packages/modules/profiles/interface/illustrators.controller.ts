import { Controller, Get, Header, Inject, Param, Query } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { PublicIllustrators } from "../application/public-illustrators.js";

export const PUBLIC_ILLUSTRATORS = Symbol.for("ibm.profiles.PublicIllustrators");

const listQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).optional(),
    cursor: z.string().max(200).optional(),
    styleId: z.string().uuid().optional(),
    genreId: z.string().uuid().optional(),
    ageGroupId: z.string().uuid().optional(),
    q: z.string().trim().min(1).max(100).optional(),
    availability: z.enum(["AVAILABLE", "LIMITED", "NOT_TAKING_WORK"]).optional(),
    priceUpTo: z.coerce.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
    pageCount: z.coerce.number().int().min(4).max(400).optional(),
    /** Session seed for the stable shuffle (D-43); the web keeps one for 30 minutes. */
    seed: z.string().max(64).optional(),
  })
  .strict();

/** GET /illustrators and /illustrators/{id}: public, cacheable for 60 s (SAD 20, SDD 5.2). */
@Controller("illustrators")
export class IllustratorsController {
  constructor(@Inject(PUBLIC_ILLUSTRATORS) private readonly illustrators: PublicIllustrators) {}

  @Get()
  @Header("cache-control", "public, max-age=60")
  list(@Query() query: unknown) {
    const q = parseInput(listQuery, query);
    return this.illustrators.list({ styleId: q.styleId, genreId: q.genreId, ageGroupId: q.ageGroupId, q: q.q, availability: q.availability, priceUpTo: q.priceUpTo, currency: q.currency, pageCount: q.pageCount, seed: q.seed }, q.limit ?? 20, q.cursor);
  }

  @Get(":id")
  @Header("cache-control", "public, max-age=60")
  get(@Param("id") id: string) {
    return this.illustrators.get(parseInput(z.string().uuid(), id));
  }
}
