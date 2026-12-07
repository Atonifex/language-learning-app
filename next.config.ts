/**
 * Next.js config. `withSerwist` (Turbopack flavour) only registers esbuild as a
 * server external so the service-worker route can bundle app/sw.ts at build time.
 */
import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Content JSON is read from disk by server code; make sure it ships with the functions.
  outputFileTracingIncludes: {
    "/api/**": ["./content/**/*.json", "./data/lexicon/**/*.json"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Microphone is needed for speaking; camera and geolocation are not.
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
