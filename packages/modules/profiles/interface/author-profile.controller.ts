import { Body, Controller, Get, Inject, NotFoundException, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { AuthorProfiles } from "../application/author-profiles.js";

export const AUTHOR_PROFILES = Symbol.for("ibm.profiles.AuthorProfiles");

const authorProfileSchema = z
  .object({
    bio: z.string().max(2000).nullable(),
    country: z.string().trim().toUpperCase().nullable(),
    photoMediaId: z.string().uuid().nullable().optional(),
  })
  .strict();

/** GET and PUT /me/author-profile (FR-PROF-01). Not found for other roles. */
@Controller("me/author-profile")
@UseGuards(SessionGuard)
export class AuthorProfileController {
  constructor(@Inject(AUTHOR_PROFILES) private readonly profiles: AuthorProfiles) {}

  @Get()
  get(@CurrentPrincipal() p: Principal) {
    this.requireAuthor(p);
    return this.profiles.get(p.userId);
  }

  @Put()
  put(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    this.requireAuthor(p);
    return this.profiles.put(p.userId, parseInput(authorProfileSchema, body));
  }

  private requireAuthor(p: Principal): void {
    if (p.role !== "AUTHOR") throw new NotFoundException();
  }
}
