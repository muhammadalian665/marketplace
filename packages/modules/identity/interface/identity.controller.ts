import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { RegisterUser } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";
import { SignIn, SignOut } from "../application/sign-in.js";
import type { Principal } from "../application/authenticate-session.js";
import { clearedSessionCookie, readSessionCookie, sessionCookie } from "./session-cookie.js";
import { CurrentPrincipal, SessionGuard } from "./session.guard.js";

export const REGISTER_USER = Symbol.for("ibm.identity.RegisterUser");
export const VERIFY_EMAIL = Symbol.for("ibm.identity.VerifyEmail");
export const SIGN_IN = Symbol.for("ibm.identity.SignIn");
export const SIGN_OUT = Symbol.for("ibm.identity.SignOut");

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

  /** DELETE /auth/sessions/current: sign out. */
  @Delete("sessions/current")
  @HttpCode(204)
  async deleteCurrentSession(@Req() req: { headers: { cookie?: string } }, @Res({ passthrough: true }) reply: Reply): Promise<void> {
    const token = readSessionCookie(req.headers.cookie);
    if (token) await this.signOut.execute(token);
    reply.header("set-cookie", clearedSessionCookie());
  }
}

/** GET /me: the signed-in account (SDD 5.2). */
@Controller("me")
@UseGuards(SessionGuard)
export class MeController {
  @Get()
  me(@CurrentPrincipal() p: Principal) {
    return { userId: p.userId, role: p.role, accountStatus: p.accountStatus, emailVerified: p.emailVerified, mfaVerified: p.mfaVerified };
  }
}
