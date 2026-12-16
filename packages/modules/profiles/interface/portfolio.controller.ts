import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Portfolio } from "../application/portfolio.js";

export const PORTFOLIO = Symbol.for("ibm.profiles.Portfolio");

const id = z.string().uuid();
const caption = z.string().max(300).nullable();
const addSchema = z.object({ mediaId: id, caption: caption.optional() }).strict();
const orderSchema = z.object({ order: z.array(id).max(20) }).strict();
const captionSchema = z.object({ caption }).strict();

/** /me/portfolio-items (SDD 5.2, FR-PROF-03). */
@Controller("me/portfolio-items")
@UseGuards(SessionGuard)
export class PortfolioController {
  constructor(@Inject(PORTFOLIO) private readonly portfolio: Portfolio) {}

  @Get()
  async list(@CurrentPrincipal() p: Principal) {
    this.requireIllustrator(p);
    return { items: await this.portfolio.list(p.userId) };
  }

  @Post()
  @HttpCode(201)
  add(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    this.requireIllustrator(p);
    const b = parseInput(addSchema, body);
    return this.portfolio.add(p.userId, b.mediaId, b.caption ?? null);
  }

  @Patch()
  @HttpCode(204)
  async reorder(@CurrentPrincipal() p: Principal, @Body() body: unknown): Promise<void> {
    this.requireIllustrator(p);
    await this.portfolio.reorder(p.userId, parseInput(orderSchema, body).order);
  }

  @Patch(":id")
  @HttpCode(204)
  async caption(@CurrentPrincipal() p: Principal, @Param("id") itemId: string, @Body() body: unknown): Promise<void> {
    this.requireIllustrator(p);
    await this.portfolio.caption(p.userId, parseInput(id, itemId), parseInput(captionSchema, body).caption);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentPrincipal() p: Principal, @Param("id") itemId: string): Promise<void> {
    this.requireIllustrator(p);
    await this.portfolio.remove(p.userId, parseInput(id, itemId));
  }

  private requireIllustrator(p: Principal): void {
    if (p.role !== "ILLUSTRATOR") throw new NotFoundException();
  }
}
