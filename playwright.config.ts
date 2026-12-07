/**
 * End-to-end tests on a phone-sized Chromium (Ivan uses a Galaxy S26 in Chrome).
 * The server runs in mock mode (PRIMER_FORCE_MOCKS=1) so tests never spend money and
 * never depend on keys. Fake media flags let recording flows run without a microphone.
 *
 * Run: npm run e2e   (builds first if no build exists; reuses a running server on 3110)
 */
import { defineConfig, devices } from "@playwright/test";

const PORT = 3110;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // one shared server and IndexedDB per test context; keep it simple
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Pixel 7"],
    browserName: "chromium",
    viewport: { width: 412, height: 915 },
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/status`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { PRIMER_FORCE_MOCKS: "1", CRON_SECRET: "e2e-secret" },
  },
});
