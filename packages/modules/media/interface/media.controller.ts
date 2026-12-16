import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Uploads } from "../application/uploads.js";

export const UPLOADS = Symbol.for("ibm.media.Uploads");

const intentSchema = z
  .object({
    purpose: z.enum(["PORTFOLIO", "AVATAR", "ATTACHMENT"]),
    sizeBytes: z.number().int().positive(),
    contentType: z.string().max(100),
  })
  .strict();
const idSchema = z.string().uuid();

/** Signed direct uploads (SAD 16, SDD 5.2 and 7.3). */
@Controller("media")
@UseGuards(SessionGuard)
export class MediaController {
  constructor(@Inject(UPLOADS) private readonly uploads: Uploads) {}

  @Post("upload-intents")
  @HttpCode(201)
  intent(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    const { purpose, sizeBytes, contentType } = parseInput(intentSchema, body);
    return this.uploads.requestUpload({ userId: p.userId, role: p.role }, purpose, sizeBytes, contentType);
  }

  @Post(":id/confirm")
  @HttpCode(202)
  confirm(@CurrentPrincipal() p: Principal, @Param("id") id: string) {
    return this.uploads.confirm(p.userId, parseInput(idSchema, id));
  }

  @Get(":id")
  status(@CurrentPrincipal() p: Principal, @Param("id") id: string) {
    return this.uploads.status(p.userId, parseInput(idSchema, id));
  }
}
