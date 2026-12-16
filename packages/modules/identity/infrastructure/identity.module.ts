import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, SecretBox, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { RegisterUser } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";
import { IdentityController, REGISTER_USER, VERIFY_EMAIL } from "../interface/identity.controller.js";

/** Identity module wiring. Expects PRISMA, CONFIG and CLOCK to be provided globally. */
@Module({
  controllers: [IdentityController],
  providers: [
    {
      provide: REGISTER_USER,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new RegisterUser(new PrismaIdentityStore(db), new Argon2PasswordHasher(), new CryptoTokenFactory(), new SecretBox(config.SESSION_SECRET), clock),
    },
    {
      provide: VERIFY_EMAIL,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new VerifyEmail(new PrismaIdentityStore(db), new CryptoTokenFactory(), clock),
    },
  ],
})
export class IdentityModule {}
