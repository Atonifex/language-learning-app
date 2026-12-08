/**
 * Accent Lab: open a drill, record with Chrome's fake microphone (a steady beep), and
 * check the Pitch Tuner canvas draws and the per-syllable verdicts render.
 */
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

test("drill: record with the fake mic, tuner canvas and per-syllable verdicts render", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.goto("/accent");
  await page.getByRole("link", { name: /Drills/ }).click();
  await expect(page).toHaveURL(/\/accent\/drill$/);
  await page.locator('a[href^="/accent/drill/"]').first().click();
  await expect(page).toHaveURL(/\/accent\/drill\/[\w-]+/);

  const panel = page.getByTestId("practice-panel");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const tuner = panel.getByRole("img", { name: /^Pitch tuner\./ });
  await expect(tuner).toBeVisible();

  await panel.getByTestId("record").click();
  const meter = panel.getByRole("meter", { name: "Mic level" });
  await expect(meter).toBeVisible();
  // The fake device beeps about once a second. Count beep onsets on the live level
  // meter and stop after three, so the take holds enough voiced audio to grade.
  const beeps = await meter.evaluate((m) => new Promise<number>((resolve, reject) => {
    let n = 0;
    let wasOn = false;
    const fail = setTimeout(() => reject(new Error(`only ${n} beeps heard`)), 15_000);
    const obs = new MutationObserver(() => {
      const on = Number(m.getAttribute("aria-valuenow")) > 0;
      if (on && !wasOn && ++n >= 3) { obs.disconnect(); clearTimeout(fail); resolve(n); }
      wasOn = on;
    });
    obs.observe(m, { attributes: true, attributeFilter: ["aria-valuenow"] });
  }));
  expect(beeps).toBe(3);
  await panel.getByTestId("stop").click();

  const result = panel.getByTestId("result");
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.getByText(/^Tones /)).toBeVisible();
  await expect(result.getByTestId("tip")).toHaveText(/\S/);

  // Canvas: drawn (non-blank pixels) at a usable size.
  const box = await tuner.boundingBox();
  expect(box!.width).toBeGreaterThan(200);
  expect(box!.height).toBeGreaterThan(100);
  const inked = await tuner.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });
  expect(inked).toBeGreaterThan(1000);

  // Per-syllable verdicts: every syllable in the tuner's label has a verdict now.
  const label = (await tuner.getAttribute("aria-label"))!;
  const verdicts = label.replace(/^Pitch tuner\.\s*/, "").split(", ");
  expect(verdicts.length).toBeGreaterThan(0);
  for (const v of verdicts) expect(v, label).toMatch(/: (good|close|needs work)$/);
  // ...and the written verdicts: one line per syllable to fix, or the syllables that were right.
  await expect(result.getByRole("listitem").or(result.getByText(/^Right: /)).first()).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});
