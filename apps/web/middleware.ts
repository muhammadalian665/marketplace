import { NextResponse, type NextRequest } from "next/server";

/** D-43: one search seed per visitor for 30 minutes, so ranked results page stably. */
export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (!req.cookies.get("search_seed")) {
    res.cookies.set("search_seed", crypto.randomUUID().slice(0, 16), { maxAge: 1800, sameSite: "lax", path: "/", httpOnly: true });
  }
  return res;
}

export const config = { matcher: ["/projects", "/illustrators"] };
