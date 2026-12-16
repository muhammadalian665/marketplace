import {
  createParamDecorator, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException,
  type CanActivate, type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthenticateSession, type Principal } from "../application/authenticate-session.js";
import { readSessionCookie } from "./session-cookie.js";

export const AUTHENTICATE_SESSION = Symbol.for("ibm.identity.AuthenticateSession");
const ALLOW_WITHOUT_MFA = "ibm.identity.allowWithoutMfa";

/** Marks routes usable before the MFA step (enrollment, the MFA step itself, sign-out, /me). */
export const AllowWithoutMfa = () => SetMetadata(ALLOW_WITHOUT_MFA, true);

interface RequestWithPrincipal {
  headers: { cookie?: string };
  principal?: Principal;
}

/**
 * Requires a valid session; attaches the Principal to the request. Sessions that still
 * owe an MFA step may only reach routes marked AllowWithoutMfa (FR-AUTH-05).
 * Object-level checks stay in each module's policy (SAD section 14).
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTHENTICATE_SESSION) private readonly authenticate: AuthenticateSession,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = await this.authenticate.execute(readSessionCookie(req.headers.cookie));
    if (!principal) throw new UnauthorizedException();
    req.principal = principal;
    if (principal.mfaRequired && !principal.mfaVerified) {
      const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA, [ctx.getHandler(), ctx.getClass()]);
      if (!allowed) throw new ForbiddenException("Multi-factor verification is required.");
    }
    return true;
  }
}

/** Administrator endpoints: use after SessionGuard (SDD 5.2: administrator with MFA). */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const p = ctx.switchToHttp().getRequest<RequestWithPrincipal>().principal;
    if (!p) throw new UnauthorizedException();
    if (p.role !== "ADMINISTRATOR" || !p.mfaVerified) throw new ForbiddenException();
    return true;
  }
}

/** The signed-in caller; use on routes protected by SessionGuard. */
export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<RequestWithPrincipal>().principal;
  if (!p) throw new UnauthorizedException();
  return p;
});
