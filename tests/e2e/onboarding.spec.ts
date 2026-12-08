/**
 * Onboarding: hub → Meet the Narrator (partner name 小林, goals, minutes, pinyin, voice)
 * → Placement (word grid, listening, reading, typed speaking, skipped read-aloud) →
 * summary. The partner name then shows in Settings.
 */
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

test("onboarding: Narrator → Placement → summary, partner name carries through", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  const t = (id: string) => page.getByTestId(id);

  await page.goto("/onboarding");
  await expect(t("onboarding-hub")).toBeVisible({ timeout: 30_000 });
  await expect(t("status-narrator")).toHaveText(/To do/);
  await t("go-narrator").click();

  // Meet the Narrator.
  await expect(t("narrator-flow")).toBeVisible();
  await t("narrator-next").click(); // hello
  await t("partner-name").fill("小林");
  await t("narrator-next").click();
  await t("goal-travel").click();
  await t("goal-family").click();
  await t("narrator-next").click();
  await t("minutes-10").click();
  await t("narrator-next").click();
  await t("pinyin-always").click();
  await t("narrator-next").click();
  await t("voice-male").click();
  await t("narrator-next").click();
  const recap = t("narrator-recap");
  await expect(recap).toBeVisible();
  await expect(recap).toContainText("小林");
  await expect(recap).toContainText("10 minutes");
  await t("start-placement").click();

  // Placement intro → word grid rounds until the estimate.
  await expect(page).toHaveURL(/\/onboarding\/placement/);
  await t("placement-start").click();
  const estimate = t("grid-estimate");
  for (let round = 0; round < 10 && !(await estimate.isVisible()); round++) {
    await expect(t("word-grid")).toBeVisible();
    const tiles = t("grid-tile");
    const n = await tiles.count();
    for (let i = 0; i < Math.max(1, n - 3 - round); i++) await tiles.nth(i).click();
    await t("grid-done").click();
    await expect(t("grid-feedback")).toBeVisible();
    await t("grid-next").click();
    await expect(t("word-grid").or(estimate)).toBeVisible();
  }
  await expect(estimate).toBeVisible();
  await t("grid-continue").click();

  // Listening: play each clip, pick an answer, see the why.
  const clipCard = page.locator('[data-testid^="listening-"]').filter({ has: t("play-clip") });
  await expect(clipCard.getByText(/^Clip 1 of \d+$/)).toBeVisible();
  const clips = Number((await clipCard.getByText(/^Clip 1 of \d+$/).innerText()).split(" of ")[1]);
  for (let clip = 1; clip <= clips; clip++) {
    await expect(clipCard.getByText(`Clip ${clip} of ${clips}`)).toBeVisible();
    await t("play-clip").click();
    await clipCard.locator('button[data-testid^="choice-"]').first().click();
    await expect(clipCard.locator('[data-testid^="why-"]')).toBeVisible();
    await t("listening-next").click();
  }

  // Reading: answer every question, reading the why.
  await expect(t("reading")).toBeVisible();
  const questions = t("reading").locator('fieldset[data-testid^="mcq-"]');
  for (let q = 0; q < (await questions.count()); q++) {
    await questions.nth(q).locator('button[data-testid^="choice-"]').first().click();
    await expect(questions.nth(q).locator('[data-testid^="why-"]')).toBeVisible();
  }
  await t("reading-next").click();

  // Speaking, typed fallback.
  await expect(t("speaking")).toBeVisible();
  await t("speaking-text").fill("我周末去了朋友家。我们吃饭了。他跑的很快。然后我回家了。我很累。");
  await t("speaking-submit").click();
  await expect(t("speaking-result")).toBeVisible({ timeout: 30_000 });
  await t("speaking-next").click();

  // Read-aloud: skip the recordings.
  await t("readaloud-skip").first().click();

  // Summary: three focus items.
  await expect(t("placement-summary")).toBeVisible({ timeout: 30_000 });
  await expect(t("focus-list").locator("li")).toHaveCount(3);

  // Hub shows both done; the partner name is in Settings.
  await page.goto("/onboarding");
  await expect(t("status-narrator")).toHaveText(/Done/);
  await expect(t("status-placement")).toHaveText(/Done/);
  await page.goto("/more/settings");
  await expect(page.getByLabel("Partner's name")).toHaveValue("小林", { timeout: 15_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});
