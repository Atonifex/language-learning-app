/**
 * Vitest config. Unit tests live next to the code as *.test.ts(x) or under tests/unit.
 * jsdom gives React component tests a DOM; fake-indexeddb (in tests/setup.ts) lets the
 * local Dexie database run in Node without a browser.
 */
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "."), "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules", ".next", "tests/e2e/**"],
    coverage: { include: ["lib/**", "server/**"], reporter: ["text-summary", "html"] },
  },
});
