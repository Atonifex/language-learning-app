/**
 * Smoke test: every main screen renders on a phone viewport with no page errors,
 * no failed same-origin requests and no hydration warnings. Catches broken imports,
 * missing routes and client crashes across the whole app in one pass.
 */
import { expect, test, type Page } from "@playwright/test";

const ROUTES = [
  "/", "/session", "/cards", "/cards/rip", "/cards/browse", "/onboarding", "/onboarding/sort",
  "/story", "/story/meet-the-family", "/story/remix", "/talk", "/arcade",
  "/accent", "/accent/fast-speech", "/accent/intonation", "/accent/family", "/accent/shadow",
  "/news", "/progress", "/more", "/more/settings", "/more/life-hooks", "/login", "/offline",
];

function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|Minified React error|Uncaught/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on("response", (r) => {
    const u = new URL(r.url());
    // Same-origin 5xx is always a bug; 4xx is a bug except expected auth/rate answers.
    if (u.origin === new URL(page.url() || "http://localhost").origin && (r.status() >= 500 || [400, 404].includes(r.status()))) {
      problems.push(`${r.status()} ${u.pathname}`);
    }
  });
  return problems;
}

for (const route of ROUTES) {
  test(`renders ${route}`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

test("cron route rejects calls without the secret", async ({ request }) => {
  expect((await request.get("/api/cron/news")).status()).toBe(401);
  const ok = await request.get("/api/cron/news", { headers: { Authorization: "Bearer e2e-secret" } });
  expect(ok.status()).toBe(200);
});
