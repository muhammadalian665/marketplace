import { Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Put, UseGuards } from "@nestjs/common";
import { CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { Favourites } from "../application/favourites.js";

export const FAVOURITES = Symbol.for("ibm.discovery.Favourites");

/** SDD 5.1: GET, PUT, DELETE /me/favourites. */
@Controller("me/favourites")
@UseGuards(SessionGuard)
export class FavouritesController {
  constructor(@Inject(FAVOURITES) private readonly favourites: Favourites) {}

  @Get()
  async list(@CurrentPrincipal() p: Principal) {
    return { items: (await this.favourites.list(p)).map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })) };
  }

  @Put(":targetId")
  @HttpCode(204)
  async add(@CurrentPrincipal() p: Principal, @Param("targetId", ParseUUIDPipe) targetId: string) {
    await this.favourites.add(p, targetId);
  }

  @Delete(":targetId")
  @HttpCode(204)
  async remove(@CurrentPrincipal() p: Principal, @Param("targetId", ParseUUIDPipe) targetId: string) {
    await this.favourites.remove(p, targetId);
  }
}
