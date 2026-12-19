import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { AccountDeletion } from "../application/deletion.js";
import { DataExports } from "../application/data-export.js";

export const ACCOUNT_DELETION = Symbol.for("ibm.privacy.AccountDeletion");
export const DATA_EXPORTS = Symbol.for("ibm.privacy.DataExports");

const deletionSchema = z.object({ erasure: z.boolean().optional() }).strict();

/** SDD 5.1: POST, DELETE /me/deletion-request (FR-PRIV-02, D-62, D-89). */
@Controller("me")
@UseGuards(SessionGuard)
export class PrivacyController {
  constructor(
    @Inject(ACCOUNT_DELETION) private readonly deletion: AccountDeletion,
    @Inject(DATA_EXPORTS) private readonly exports: DataExports,
  ) {}

  /** FR-PRIV-01: POST /me/data-exports; the worker prepares it. */
  @Post("data-exports")
  @HttpCode(202)
  requestExport(@CurrentPrincipal() p: Principal) {
    return this.exports.request(p.userId);
  }

  @Get("data-exports/:id")
  async getExport(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    const r = await this.exports.get(p.userId, id);
    return { ...r, expiresAt: r.expiresAt?.toISOString() ?? null };
  }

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
