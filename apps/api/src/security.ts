import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

/** API response headers (SDD 12.1). The API serves JSON only, so its CSP denies everything. */
export const SECURITY_HEADERS: Record<string, string> = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cross-origin-opener-policy": "same-origin",
};

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defence (SAD section 14): SameSite=Lax cookies plus an Origin check on every
 * state-changing request; requests without a matching Origin are refused.
 */
export function registerSecurity(fastify: FastifyInstance, allowedOrigins: readonly string[]): void {
  const allowed = new Set(allowedOrigins.map((o) => new URL(o).origin));

  fastify.addHook("onRequest", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!STATE_CHANGING.has(req.method)) return;
    const origin = req.headers.origin;
    if (typeof origin === "string" && allowed.has(origin)) return;
    await reply
      .status(403)
      .header("content-type", "application/problem+json")
      .send({
        type: "https://api.illustratedmarketplace.example/problems/forbidden",
        title: "This action is not allowed",
        status: 403,
        detail: "Missing or unexpected Origin header.",
        correlationId: String(req.id),
      });
  });

  fastify.addHook("onSend", async (_req: FastifyRequest, reply: FastifyReply) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    // Private by default; routes that opt into caching (public profiles, reference data, SAD 20) keep theirs.
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
  });
}
