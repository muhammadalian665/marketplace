import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Req, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { RegisterUser } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";
import { SignIn, SignOut } from "../application/sign-in.js";
import { ConfirmPasswordReset, RequestPasswordReset } from "../application/password-reset.js";
import { ManageSessions } from "../application/manage-sessions.js";
import { MfaEnrollment } from "../application/mfa-enrollment.js";
import { VerifySessionMfa } from "../application/verify-session-mfa.js";
import { AccountSettings } from "../application/account-settings.js";
import type { Principal } from "../application/authenticate-session.js";
import { clearedSessionCookie, readSessionCookie, sessionCookie } from "./session-cookie.js";
import { AllowWithoutMfa, CurrentPrincipal, SessionGuard } from "./session.guard.js";

export const REGISTER_USER = Symbol.for("ibm.identity.RegisterUser");
export const VERIFY_EMAIL = Symbol.for("ibm.identity.VerifyEmail");
export const SIGN_IN = Symbol.for("ibm.identity.SignIn");
export const SIGN_OUT = Symbol.for("ibm.identity.SignOut");
export const REQUEST_PASSWORD_RESET = Symbol.for("ibm.identity.RequestPasswordReset");
export const CONFIRM_PASSWORD_RESET = Symbol.for("ibm.identity.ConfirmPasswordReset");

export const MANAGE_SESSIONS = Symbol.for("ibm.identity.ManageSessions");

export const MFA_ENROLLMENT = Symbol.for("ibm.identity.MfaEnrollment");
export const VERIFY_SESSION_MFA = Symbol.for("ibm.identity.VerifySessionMfa");
export const ACCOUNT_SETTINGS = Symbol.for("ibm.identity.AccountSettings");

const accountPatchSchema = z
  .object({ displayName: z.string().trim().min(1).max(120).optional(), timeZone: z.string().max(64).optional() })
  .strict();

const mfaStepSchema = z
  .object({ code: z.string().trim().max(20).optional(), recoveryCode: z.string().trim().max(40).optional() })
  .strict()
  .refine((v) => !!v.code !== !!v.recoveryCode, { message: "Provide either code or recoveryCode." });

const mfaCodeSchema = z.object({ code: z.string().trim().max(20) }).strict();
const sessionIdSchema = z.string().uuid();
const resetRequestSchema = z.object({ email: z.string().trim().max(254) }).strict();
const resetConfirmSchema = z.object({ token: z.string().min(1).max(200), newPassword: z.string().min(1).max(512) }).strict();

const signInSchema = z.object({ email: z.string().trim().max(254), password: z.string().min(1).max(512) }).strict();

interface Reply {
  header(name: string, value: string): Reply;
}

const verifySchema = z.object({ token: z.string().min(1).max(200) }).strict();

const registerSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(512),
    displayName: z.string().trim().min(1).max(120),
    role: z.enum(["AUTHOR", "ILLUSTRATOR"]),
    timeZone: z.string().max(64).optional(),
  })
  .strict();

/** /api/v1/auth endpoints (SDD 5.2). */
@Controller("auth")
export class IdentityController {
  constructor(
    @Inject(REGISTER_USER) private readonly registerUser: RegisterUser,
    @Inject(VERIFY_EMAIL) private readonly verifyEmail: VerifyEmail,
    @Inject(SIGN_IN) private readonly signIn: SignIn,
    @Inject(SIGN_OUT) private readonly signOut: SignOut,
    @Inject(REQUEST_PASSWORD_RESET) private readonly requestReset: RequestPasswordReset,
    @Inject(CONFIRM_PASSWORD_RESET) private readonly confirmReset: ConfirmPasswordReset,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}

  /** POST /auth/register: create account (FR-AUTH-01). 201 with the new user id; 409 if taken (D-88). */
  @Post("register")
  @HttpCode(201)
  async register(@Body() body: unknown, @Req() req: { ip: string }): Promise<{ userId: string; emailVerificationRequired: true }> {
    await this.limiter.enforce(`register:ip:${req.ip}`, RATE_LIMITS.registrationIp);
    const input = parseInput(registerSchema, body);
    const { userId } = await this.registerUser.execute(input);
    return { userId, emailVerificationRequired: true };
  }

  /** POST /auth/verify-email: confirm email token (FR-AUTH-02). */
  @Post("verify-email")
  @HttpCode(204)
  async verify(@Body() body: unknown): Promise<void> {
    const { token } = parseInput(verifySchema, body);
    await this.verifyEmail.execute(token);
  }

  /** POST /auth/sessions: sign in; sets the session cookie (FR-AUTH-03). */
  @Post("sessions")
  @HttpCode(201)
  async createSession(
    @Body() body: unknown,
    @Req() req: { ip: string; headers: { "user-agent"?: string } },
    @Res({ passthrough: true }) reply: Reply,
  ) {
    const { email, password } = parseInput(signInSchema, body);
    const r = await this.signIn.execute({ email, password, ip: req.ip, userAgent: req.headers["user-agent"] ?? null });
    reply.header("set-cookie", sessionCookie(r.sessionToken, r.absoluteExpiresAt));
    return { userId: r.userId, role: r.role, mfaRequired: r.mfaRequired, pendingDeletion: r.pendingDeletion, reactivated: r.reactivated };
  }

  /**
   * POST /auth/password-reset: always 202 with the same body, whether or not the email
   * exists (SAD 14). Uses the sign-in per-IP limit against email bombing.
   */
  @Post("password-reset")
  @HttpCode(202)
  async passwordReset(@Body() body: unknown, @Req() req: { ip: string }): Promise<{ status: "accepted" }> {
    await this.limiter.enforce(`signin:ip:${req.ip}`, RATE_LIMITS.signInIp);
    const { email } = parseInput(resetRequestSchema, body);
    await this.requestReset.execute(email);
    return { status: "accepted" };
  }

  /** POST /auth/password-reset/confirm: set a new password; all sessions are revoked. */
  @Post("password-reset/confirm")
  @HttpCode(204)
  async passwordResetConfirm(@Body() body: unknown): Promise<void> {
    const { token, newPassword } = parseInput(resetConfirmSchema, body);
    await this.confirmReset.execute(token, newPassword);
  }

  /** DELETE /auth/sessions/current: sign out. */
  @Delete("sessions/current")
  @HttpCode(204)
  async deleteCurrentSession(@Req() req: { headers: { cookie?: string } }, @Res({ passthrough: true }) reply: Reply): Promise<void> {
    const token = readSessionCookie(req.headers.cookie);
    if (token) await this.signOut.execute(token);
    reply.header("set-cookie", clearedSessionCookie());
  }
}

/** GET /auth/sessions and DELETE /auth/sessions/{id} (FR-AUTH-06). */
@Controller("auth/sessions")
@UseGuards(SessionGuard)
export class SessionsController {
  constructor(@Inject(MANAGE_SESSIONS) private readonly sessions: ManageSessions) {}

  @Get()
  async list(@CurrentPrincipal() p: Principal) {
    return { items: await this.sessions.list(p.userId, p.sessionId) };
  }

  @Delete(":id")
  @HttpCode(204)
  async revoke(@CurrentPrincipal() p: Principal, @Param("id") id: string): Promise<void> {
    await this.sessions.revoke(p.userId, parseInput(sessionIdSchema, id));
  }
}

/** POST /auth/sessions/current/mfa: the MFA step after password sign-in (FR-AUTH-05). */
@Controller("auth/sessions/current/mfa")
@UseGuards(SessionGuard)
@AllowWithoutMfa()
export class MfaStepController {
  constructor(@Inject(VERIFY_SESSION_MFA) private readonly verify: VerifySessionMfa) {}

  @Post()
  @HttpCode(204)
  async step(@CurrentPrincipal() p: Principal, @Body() body: unknown): Promise<void> {
    await this.verify.execute(p.userId, p.sessionId, parseInput(mfaStepSchema, body));
  }
}

/** TOTP enrollment for the signed-in user (FR-AUTH-05). Open before the MFA step so administrators can enrol. */
@Controller("me/mfa")
@UseGuards(SessionGuard)
@AllowWithoutMfa()
export class MfaController {
  constructor(@Inject(MFA_ENROLLMENT) private readonly enrollment: MfaEnrollment) {}

  @Post("enrollment")
  @HttpCode(201)
  start(@CurrentPrincipal() p: Principal) {
    return this.enrollment.start(p.userId);
  }

  @Post("enrollment/confirmation")
  @HttpCode(200)
  confirm(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.enrollment.confirm(p.userId, p.sessionId, parseInput(mfaCodeSchema, body).code);
  }
}

/** GET /me: the signed-in account (SDD 5.2). */
@Controller("me")
@UseGuards(SessionGuard)
export class MeController {
  constructor(@Inject(ACCOUNT_SETTINGS) private readonly settings: AccountSettings) {}

  @Get()
  @AllowWithoutMfa()
  async me(@CurrentPrincipal() p: Principal) {
    return {
      ...(await this.settings.get(p.userId)),
      userId: p.userId, role: p.role, accountStatus: p.accountStatus, emailVerified: p.emailVerified,
      mfaRequired: p.mfaRequired, mfaEnabled: p.mfaEnabled, mfaVerified: p.mfaVerified,
    };
  }

  /** PATCH /me: display name and time zone. */
  @Patch()
  async update(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.settings.update(p.userId, parseInput(accountPatchSchema, body));
  }
}
