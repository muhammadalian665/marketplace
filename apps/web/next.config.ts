import type { NextConfig } from "next";

/**
 * The browser calls /api/v1 on the web origin; app/api/v1/[...path]/route.ts forwards it
 * to the API at request time (not a build-time rewrite, so one image runs everywhere).
 * apps/web never imports server packages (SDD 2, rule 4).
 */
const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default config;
