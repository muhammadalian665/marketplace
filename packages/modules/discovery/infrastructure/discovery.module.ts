import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { PRISMA } from "@ibm/platform";
import { IdentityModule } from "../../identity/index.js";
import { Favourites } from "../application/favourites.js";
import { FAVOURITES, FavouritesController } from "../interface/favourites.controller.js";
import { PrismaFavouritesStore } from "./prisma-favourites-store.js";

@Module({
  imports: [IdentityModule],
  controllers: [FavouritesController],
  providers: [{ provide: FAVOURITES, inject: [PRISMA], useFactory: (db: PrismaClient) => new Favourites(new PrismaFavouritesStore(db)) }],
})
export class DiscoveryModule {}
