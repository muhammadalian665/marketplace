import { Body, Controller, Get, Headers, HttpCode, Inject, NotFoundException, Post, Put, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { moneyFromJson, moneyToJson, SUPPORTED_CURRENCIES, ValidationError } from "@ibm/shared";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import type { IllustratorProfileState } from "../domain/illustrator-profile.js";
import { IllustratorProfiles } from "../application/illustrator-profiles.js";

export const ILLUSTRATOR_PROFILES = Symbol.for("ibm.profiles.IllustratorProfiles");

const moneySchema = z.object({ amountMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), currency: z.enum(SUPPORTED_CURRENCIES) }).strict();
const ids = z.array(z.string().uuid()).max(20);

const putSchema = z
  .object({
    bio: z.string().max(2000).nullable().optional(),
    country: z.string().trim().toUpperCase().nullable().optional(),
    styleIds: ids.optional(),
    genreIds: ids.optional(),
    ageGroupIds: ids.optional(),
    priceMin32: moneySchema.nullable().optional(),
    priceMax32: moneySchema.nullable().optional(),
    perSpreadRate: moneySchema.nullable().optional(),
    availability: z.enum(["AVAILABLE", "LIMITED", "NOT_TAKING_WORK"]).optional(),
    availableFrom: z.string().date().nullable().optional(),
    booksIllustrated: z.number().int().min(0).max(10_000).nullable().optional(),
    watermarkOptIn: z.boolean().optional(),
    visibility: z.enum(["VISIBLE", "HIDDEN"]).optional(),
  })
  .strict();

interface Reply {
  header(name: string, value: string): Reply;
}

function toJson(s: IllustratorProfileState) {
  return {
    bio: s.bio, country: s.country, styleIds: s.styleIds, genreIds: s.genreIds, ageGroupIds: s.ageGroupIds,
    priceMin32: moneyToJson(s.priceMin32), priceMax32: moneyToJson(s.priceMax32), perSpreadRate: moneyToJson(s.perSpreadRate),
    availability: s.availability, availableFrom: s.availableFrom, booksIllustrated: s.booksIllustrated, watermarkOptIn: s.watermarkOptIn,
    reviewStatus: s.reviewStatus, rejectionReason: s.rejectionReason, visibility: s.visibility, version: s.version,
  };
}

function parseIfMatch(h: string | undefined): number | null {
  if (!h) return null;
  const m = /^(?:W\/)?"?(\d+)"?$/.exec(h.trim());
  if (!m) throw new ValidationError([{ field: "If-Match", message: "Send the ETag you received." }]);
  return Number(m[1]);
}

/** GET and PUT /me/illustrator-profile (FR-PROF-02, FR-PROF-05). ETag and If-Match per SDD 5.1. */
@Controller("me/illustrator-profile")
@UseGuards(SessionGuard)
export class IllustratorProfileController {
  constructor(@Inject(ILLUSTRATOR_PROFILES) private readonly profiles: IllustratorProfiles) {}

  @Get()
  async get(@CurrentPrincipal() p: Principal, @Res({ passthrough: true }) reply: Reply) {
    this.requireIllustrator(p);
    const s = await this.profiles.get(p.userId);
    reply.header("etag", `"${s.version}"`);
    return { ...toJson(s), missingForSubmission: await this.profiles.missingForSubmission(p.userId) };
  }

  /** POST /me/illustrator-profile/submission: submit for review (FR-PROF-04). */
  @Post("submission")
  @HttpCode(200)
  async submit(@CurrentPrincipal() p: Principal, @Res({ passthrough: true }) reply: Reply) {
    this.requireIllustrator(p);
    const s = await this.profiles.submit(p.userId);
    reply.header("etag", `"${s.version}"`);
    return toJson(s);
  }

  @Put()
  async put(
    @CurrentPrincipal() p: Principal,
    @Body() body: unknown,
    @Headers("if-match") ifMatch: string | undefined,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    this.requireIllustrator(p);
    const input = parseInput(putSchema, body);
    const { priceMin32, priceMax32, perSpreadRate, ...rest } = input;
    const s = await this.profiles.update(
      p.userId,
      {
        ...rest,
        ...(priceMin32 !== undefined && { priceMin32: moneyFromJson(priceMin32) }),
        ...(priceMax32 !== undefined && { priceMax32: moneyFromJson(priceMax32) }),
        ...(perSpreadRate !== undefined && { perSpreadRate: moneyFromJson(perSpreadRate) }),
      },
      parseIfMatch(ifMatch),
    );
    reply.header("etag", `"${s.version}"`);
    return toJson(s);
  }

  private requireIllustrator(p: Principal): void {
    if (p.role !== "ILLUSTRATOR") throw new NotFoundException();
  }
}
