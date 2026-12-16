import { Module } from "@nestjs/common";
import type { PrismaClient } from "@ibm/db";
import { CLOCK, CONFIG, PRISMA, SecretBox, type AppConfig } from "@ibm/platform";
import type { Clock } from "@ibm/shared";
import { RegisterUser } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";
import { SignIn, SignOut } from "../application/sign-in.js";
import { ConfirmPasswordReset, RequestPasswordReset } from "../application/password-reset.js";
import { ManageSessions } from "../application/manage-sessions.js";
import { MfaEnrollment } from "../application/mfa-enrollment.js";
import { VerifySessionMfa } from "../application/verify-session-mfa.js";
import { AccountSettings } from "../application/account-settings.js";
import { TotpMfaCrypto } from "./totp.js";
import { AuthenticateSession } from "../application/authenticate-session.js";
import { RATE_LIMITER, type RateLimiter } from "@ibm/platform";
import { AdminGuard, AUTHENTICATE_SESSION, OptionalSessionGuard, SessionGuard } from "../interface/session.guard.js";
import { BlockAllPendingDeletion, RateLimitedMfaAttempts, RateLimitedSignInAttempts } from "./sign-in-adapters.js";
import { Argon2PasswordHasher } from "./argon2-hasher.js";
import { CryptoTokenFactory } from "./crypto-tokens.js";
import { PrismaIdentityStore } from "./prisma-identity-store.js";
import { CONFIRM_PASSWORD_RESET, IdentityController, MANAGE_SESSIONS, MeController, MFA_ENROLLMENT, MfaController, MfaStepController, VERIFY_SESSION_MFA, ACCOUNT_SETTINGS, SessionsController, REGISTER_USER, REQUEST_PASSWORD_RESET, SIGN_IN, SIGN_OUT, VERIFY_EMAIL } from "../interface/identity.controller.js";

/** Identity module wiring. Expects PRISMA, CONFIG and CLOCK to be provided globally. */
@Module({
  controllers: [IdentityController, SessionsController, MfaStepController, MfaController, MeController],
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
    {
      provide: SIGN_IN,
      inject: [PRISMA, RATE_LIMITER, CLOCK],
      useFactory: (db: PrismaClient, limiter: RateLimiter, clock: Clock) =>
        new SignIn(new PrismaIdentityStore(db), new Argon2PasswordHasher(), new CryptoTokenFactory(), new RateLimitedSignInAttempts(limiter), new BlockAllPendingDeletion(), clock),
    },
    {
      provide: SIGN_OUT,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new SignOut(new PrismaIdentityStore(db), new CryptoTokenFactory(), clock),
    },
    {
      provide: AUTHENTICATE_SESSION,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new AuthenticateSession(new PrismaIdentityStore(db), new CryptoTokenFactory(), clock),
    },
    {
      provide: REQUEST_PASSWORD_RESET,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new RequestPasswordReset(new PrismaIdentityStore(db), new CryptoTokenFactory(), new SecretBox(config.SESSION_SECRET), clock),
    },
    {
      provide: CONFIRM_PASSWORD_RESET,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) =>
        new ConfirmPasswordReset(new PrismaIdentityStore(db), new Argon2PasswordHasher(), new CryptoTokenFactory(), clock),
    },
    {
      provide: MANAGE_SESSIONS,
      inject: [PRISMA, CLOCK],
      useFactory: (db: PrismaClient, clock: Clock) => new ManageSessions(new PrismaIdentityStore(db), clock),
    },
    {
      provide: MFA_ENROLLMENT,
      inject: [PRISMA, CONFIG, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, clock: Clock) =>
        new MfaEnrollment(new PrismaIdentityStore(db), new TotpMfaCrypto(config.SESSION_SECRET), clock),
    },
    {
      provide: VERIFY_SESSION_MFA,
      inject: [PRISMA, CONFIG, RATE_LIMITER, CLOCK],
      useFactory: (db: PrismaClient, config: AppConfig, limiter: RateLimiter, clock: Clock) =>
        new VerifySessionMfa(new PrismaIdentityStore(db), new TotpMfaCrypto(config.SESSION_SECRET), new RateLimitedMfaAttempts(limiter), clock),
    },
    { provide: ACCOUNT_SETTINGS, inject: [PRISMA], useFactory: (db: PrismaClient) => new AccountSettings(new PrismaIdentityStore(db)) },
    SessionGuard,
    OptionalSessionGuard,
    AdminGuard,
  ],
  exports: [AUTHENTICATE_SESSION, SessionGuard, OptionalSessionGuard, AdminGuard],
})
export class IdentityModule {}
