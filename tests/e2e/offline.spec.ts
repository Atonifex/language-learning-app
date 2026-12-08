/**
 * Offline: after one online visit to /cards (service worker installed, deck in
 * IndexedDB), go offline, reload /cards and do a review from IndexedDB, then open
 * Rip Through and the Daily 15, which were never visited online. Reconnect.
 */
import { expect, test } from "@playwright/test";
import { cardStep, seedStarterDeck, watchErrors } from "./helpers";

test("cards hub and a review work offline from IndexedDB", async ({ page, context }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await seedStarterDeck(page); // visits /cards online
  // Wait for the service worker to take control, then load the pages once more online
  // so the worker's runtime cache holds them and their chunks.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
  await page.goto("/cards/review");
  await expect(page.getByRole("progressbar", { name: "Session progress" })).toBeVisible({ timeout: 30_000 });
  await page.goto("/cards");
  await expect(page.getByText(/^[1-9]\d* notes/)).toBeVisible();

  await context.setOffline(true);
  try {
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Cards", level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^[1-9]\d* notes/)).toBeVisible();
    await page.getByRole("link", { name: /Start review|Practice ahead/ }).click();
    await expect(page.getByRole("progressbar", { name: "Session progress" })).toBeVisible({ timeout: 30_000 });
    const left = page.getByText(/^\d+ left$/);
    const before = await left.innerText();
    // Answer and rate one card offline; the review is written to IndexedDB.
    let rated = false;
    for (let i = 0; i < 8 && !rated; i++) rated = (await cardStep(page, "Easy")) === "rated";
    expect(rated).toBe(true);
    await expect(left).not.toHaveText(before);
    const logs = await page.evaluate(() => new Promise<number>((resolve) => {
      const r = indexedDB.open("primer");
      r.onsuccess = () => { const q = r.result.transaction("reviewLogs").objectStore("reviewLogs").count(); q.onsuccess = () => resolve(q.result); };
    }));
    expect(logs).toBeGreaterThan(0);
    // Pages this test never opened online were warmed by the service worker at install,
    // so the core loop (Rip Through, the Daily 15) opens offline too.
    await page.goto("/cards/rip");
    await expect(page.getByRole("heading", { name: /Rip Through/ })).toBeVisible({ timeout: 30_000 });
    await page.goto("/session");
    await expect(page.getByRole("heading", { name: "How's your energy?" })).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.setOffline(false);
  }
  // Reconnect: back to the hub (retry once if a navigation started while offline lands first).
  await expect(async () => { await page.goto("/cards"); }).toPass({ timeout: 30_000 });
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  await expect(page.getByText(/[1-9]\d* reviewed today/)).toBeVisible({ timeout: 30_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});
