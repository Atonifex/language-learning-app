/**
 * Daily 15: Today → mood + minutes → warm-up cards → story segment → Upgrade Report →
 * accent micro-drill → end screen. Second test: a reload mid-session lands on the
 * same step (and the same story beat).
 */
import { expect, test, type Page } from "@playwright/test";
import { cardStep, closeSheet, seedStarterDeck, storyStep, watchErrors } from "./helpers";

const runner = (page: Page) => page.getByTestId("session-runner");
const kind = (page: Page) => runner(page).getAttribute("data-step-kind", { timeout: 2_000 }).catch(() => null);

async function startToday(page: Page, mood: "low" | "ok" | "great", minutes: 10 | 15) {
  await page.goto("/");
  const start = page.getByTestId("start-session");
  await expect(start).toBeVisible({ timeout: 30_000 });
  await start.click();
  await expect(page.getByTestId("mood-check")).toBeVisible();
  await page.getByTestId(`minutes-${minutes}`).click();
  await expect(page.getByTestId(`minutes-${minutes}`)).toHaveAttribute("aria-checked", "true");
  await page.getByTestId(`mood-${mood}`).click();
  await expect(page.getByTestId("step-header")).toBeVisible({ timeout: 30_000 });
}

test.describe("Daily 15", () => {
  test.setTimeout(240_000);

  test("plays every step through to the end screen", async ({ page }) => {
    const errors = watchErrors(page);
    await seedStarterDeck(page);
    await startToday(page, "ok", 10);

    const seen = new Set<string>();
    const progress = { warmup: 0, story: 0, drill: 0 };
    for (let guard = 0; guard < 400; guard++) {
      const k = await kind(page);
      if (!k) {
        if (await page.getByTestId("end-screen").isVisible()) break;
        continue; // between steps; the next poll picks up the new step
      }
      seen.add(k);
      if (k === "warmup_review") {
        await expect(page.getByTestId("warmup-step")).toBeVisible({ timeout: 30_000 });
        if ((await cardStep(page)) !== "none") progress.warmup++;
        continue;
      }
      if (k === "story_beat") {
        const step = page.getByTestId("story-step");
        await expect(step.or(page.getByRole("button", { name: /Skip the story today/ }))).toBeVisible({ timeout: 30_000 });
        if (await closeSheet(page)) continue;
        const end = page.getByTestId("story-step-next");
        if (await end.isVisible()) { await end.click(); continue; }
        const seg = page.getByTestId("segment-done");
        if (await seg.isVisible()) { await seg.click(); continue; }
        if (await storyStep(page, step)) progress.story++;
        continue;
      }
      if (k === "upgrade_report") {
        const doneBtn = page.getByTestId("report-done");
        const empty = page.getByTestId("report-empty");
        await expect(doneBtn.or(empty)).toBeVisible({ timeout: 30_000 });
        if (await doneBtn.isVisible()) {
          await expect(page.getByTestId("report-step")).toContainText(/\S/);
          await doneBtn.click();
        } else {
          await empty.getByRole("button").first().click();
        }
        continue;
      }
      if (k === "accent_drill") {
        // No microphone needed: move through the items without recording.
        await expect(page.getByTestId("drill-text")).toBeVisible();
        await page.getByTestId("drill-next").click();
        progress.drill++;
        continue;
      }
      throw new Error(`Unexpected step kind ${k}`);
    }

    const endScreen = page.getByTestId("end-screen");
    await expect(endScreen).toBeVisible({ timeout: 30_000 });
    expect([...seen]).toEqual(expect.arrayContaining(["warmup_review", "story_beat", "upgrade_report", "accent_drill"]));
    expect(progress.warmup, "answered some warm-up cards").toBeGreaterThan(0);
    expect(progress.story, "played some story beats").toBeGreaterThan(0);
    await expect(page.getByTestId("what-got-better")).toBeVisible();
    await expect(page.getByTestId("what-got-better")).toContainText(/\S/);
    await expect(page.getByTestId("tonight")).toBeVisible();
    await expect(page.getByTestId("tonight").locator('[lang="zh-CN"], .zh').first()).toBeVisible();
    // The end screen survives a reload.
    await page.reload();
    await expect(page.getByTestId("end-screen")).toBeVisible({ timeout: 30_000 });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("reload mid-session lands on the same step and beat", async ({ page }) => {
    const errors = watchErrors(page);
    await seedStarterDeck(page);
    await startToday(page, "ok", 15);

    // Warm-up: answer two cards, reload: still on the warm-up, the two reviewed cards are gone.
    await expect(page.getByTestId("warmup-step")).toBeVisible({ timeout: 30_000 });
    const left = page.getByTestId("warmup-step").getByText(/^\d+ left$/);
    const before = Number((await left.innerText()).split(" ")[0]);
    let rated = 0;
    for (let i = 0; i < 40 && rated < 2; i++) if ((await cardStep(page, "Easy")) === "rated") rated++;
    expect(rated).toBe(2);
    const title = await page.getByTestId("step-title").innerText();
    await page.reload();
    await expect(page.getByTestId("warmup-step")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("step-title")).toHaveText(title);
    await expect(left).toHaveText(`${before - 2} left`);

    // Skip to the story, play a few beats, reload: same step, same beat on screen.
    await page.getByTestId("skip-step").click();
    const story = page.getByTestId("story-step");
    await expect(story).toBeVisible({ timeout: 30_000 });
    // Stop on a beat boundary (just after "Continue"), so the reveal position is unambiguous.
    for (let acted = 0, last: string | null = null, i = 0; (acted < 4 || last !== "next") && i < 60; i++) {
      last = await storyStep(page, story);
      if (last) acted++;
    }
    const stepCount = await page.getByTestId("step-count").innerText();
    const tail = (await story.innerText()).replace(/\s+/g, " ").slice(-160);
    await page.reload();
    await expect(story).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("step-count")).toHaveText(stepCount);
    await expect.poll(async () => (await story.innerText()).replace(/\s+/g, " ").slice(-160)).toBe(tail);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
