import { scrubForLog } from "@ibm/platform";
import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { DomainError, RateLimitedError, ValidationError } from "@ibm/shared";

export const PROBLEM_BASE = "https://api.illustratedmarketplace.example/problems/";

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  correlationId: string;
  errors?: { field: string; message: string }[];
}

/** Thrown for 422 validation failures with field details. */
export class ValidationProblem extends HttpException {
  constructor(readonly errors: { field: string; message: string }[]) {
    super("Validation failed", HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

const TITLES: Record<number, [string, string]> = {
  400: ["bad-request", "The request is malformed"],
  401: ["unauthenticated", "Sign-in is required"],
  403: ["forbidden", "This action is not allowed"],
  404: ["not-found", "The resource was not found"],
  409: ["conflict", "The request conflicts with the current state"],
  412: ["precondition-failed", "The resource has changed"],
  422: ["validation", "Validation failed"],
  429: ["rate-limited", "Too many requests"],
  503: ["unavailable", "The service is temporarily unavailable"],
};

/** RFC 9457 problem details for every error; no stack traces leave the server (SAD section 21). */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger("ProblemFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<FastifyRequest>();
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const correlationId = String(req.id);
    const problem = this.toProblem(exception, correlationId, req.url);
    if (exception instanceof RateLimitedError) reply.header("retry-after", String(exception.retryAfterSeconds));
    if (problem.status >= 500) this.logger.error({ correlationId, err: exception instanceof Error ? scrubForLog(`${exception.name}: ${exception.message}`) : "unknown" });
    reply.status(problem.status).header("content-type", "application/problem+json").send(problem);
  }

  private toProblem(e: unknown, correlationId: string, instance: string): Problem {
    if (e instanceof ValidationError) {
      return { type: PROBLEM_BASE + "validation", title: TITLES[422]![1], status: 422, instance, correlationId, errors: e.errors };
    }
    if (e instanceof DomainError) {
      return { type: PROBLEM_BASE + e.type, title: TITLES[e.status]![1], status: e.status, detail: e.message, instance, correlationId };
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const [slug, title] = TITLES[status] ?? ["error", "Request failed"];
      const p: Problem = { type: PROBLEM_BASE + slug, title, status, instance, correlationId };
      if (e instanceof ValidationProblem) p.errors = e.errors;
      else if (status < 500 && e.message && e.message !== title) p.detail = e.message;
      return p;
    }
    return { type: PROBLEM_BASE + "internal", title: "Something went wrong", status: 500, instance, correlationId };
  }
}
