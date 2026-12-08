/**
 * Serves the compiled service worker at /serwist/sw.js (Turbopack-native Serwist;
 * the webpack plugin doesn't run under Next 16's default Turbopack build).
 * The revision changes per deploy so the precache refreshes on every release.
 */
import { createSerwistRoute } from "@serwist/turbopack";

const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  additionalPrecacheEntries: [{ url: "/offline", revision }],
  swSrc: "app/sw.ts",
  useNativeEsbuild: true,
});
