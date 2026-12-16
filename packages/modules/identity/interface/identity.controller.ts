import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITER, RATE_LIMITS, type RateLimiter } from "@ibm/platform";
import { RegisterUser } from "../application/register-user.js";
import { VerifyEmail } from "../application/verify-email.js";

export const REGISTER_USER = Symbol.for("ibm.identity.RegisterUser");
export const VERIFY_EMAIL = Symbol.for("ibm.identity.VerifyEmail");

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
}
