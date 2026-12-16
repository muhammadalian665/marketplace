/**
 * Same-origin proxy to the API service. API_URL is read at request time, so one build
 * runs unchanged in every environment (SAD 19, twelve-factor). Cookies, Set-Cookie,
 * Origin and the client address pass through, so the API's session, CSRF and
 * per-IP rate-limit checks still apply (SAD 14, 15). The web app holds no business rules.
 */
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const FORWARD_REQUEST = ["accept", "content-type", "cookie", "origin", "if-match", "idempotency-key", "user-agent", "last-event-id", "x-correlation-id"];
const DROP_RESPONSE = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length"]);

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const apiUrl = process.env.API_URL ?? "http://localhost:4000";
  const { path } = await ctx.params;
  const target = `${apiUrl}/api/v1/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;

  const headers = new Headers();
  for (const h of FORWARD_REQUEST) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // The rightmost entry is the one our load balancer appended; entries to its left are
  // client-supplied and must not be trusted for rate limits (SAD 15).
  const clientIp = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "";
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    return Response.json(
      { type: "about:blank", title: "The service is temporarily unavailable", status: 503 },
      { status: 503, headers: { "content-type": "application/problem+json" } },
    );
  }

  const out = new Headers();
  upstream.headers.forEach((v, k) => {
    if (!DROP_RESPONSE.has(k) && k !== "set-cookie") out.set(k, v);
  });
  for (const c of upstream.headers.getSetCookie()) out.append("set-cookie", c);
  return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
