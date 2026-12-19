import { Body, Controller, Delete, Get, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { AccountDeletion } from "../application/deletion.js";

export const ACCOUNT_DELETION = Symbol.for("ibm.privacy.AccountDeletion");

const deletionSchema = z.object({ erasure: z.boolean().optional() }).strict();

/** SDD 5.1: POST, DELETE /me/deletion-request (FR-PRIV-02, D-62, D-89). */
@Controller("me")
@UseGuards(SessionGuard)
export class PrivacyController {
  constructor(@Inject(ACCOUNT_DELETION) private readonly deletion: AccountDeletion) {}

  @Get("deletion-request")
  async status(@CurrentPrincipal() p: Principal) {
    const s = await this.deletion.status(p.userId);
    return s ? { scheduledFor: s.scheduledFor.toISOString(), isErasureRequest: s.isErasureRequest } : { scheduledFor: null, isErasureRequest: false };
  }

  @Post("deletion-request")
  @HttpCode(201)
  async request(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    const b = parseInput(deletionSchema, body ?? {});
    const r = await this.deletion.request(p.userId, b.erasure ?? false);
    return { ...r, scheduledFor: r.scheduledFor.toISOString() };
  }

  @Delete("deletion-request")
  @HttpCode(204)
  async cancel(@CurrentPrincipal() p: Principal) {
    await this.deletion.cancel(p.userId);
  }
}
