import { createParamDecorator, Inject, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { AuthenticateSession, type Principal } from "../application/authenticate-session.js";
import { readSessionCookie } from "./session-cookie.js";

export const AUTHENTICATE_SESSION = Symbol.for("ibm.identity.AuthenticateSession");

interface RequestWithPrincipal {
  headers: { cookie?: string };
  principal?: Principal;
}

/**
 * Requires a valid session; attaches the Principal to the request. Object-level
 * checks stay in each module's policy (SAD section 14).
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTHENTICATE_SESSION) private readonly authenticate: AuthenticateSession) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = await this.authenticate.execute(readSessionCookie(req.headers.cookie));
    if (!principal) throw new UnauthorizedException();
    req.principal = principal;
    return true;
  }
}

/** The signed-in caller; use on routes protected by SessionGuard. */
export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<RequestWithPrincipal>().principal;
  if (!p) throw new UnauthorizedException();
  return p;
});
