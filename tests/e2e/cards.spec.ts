/**
 * Cards: a mixed review with feedback (the why), Rip Through swipes driving the combo,
 * and Sort the Pile with the synthetic Pleco fixture (never data/private).
 */
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { cardStep, closeSheet, seedStarterDeck, watchErrors } from "./helpers";

const FIXTURE = path.join(__dirname, "..", "fixtures", "pleco", "sample.xml");

/** Drag an element with real pointer events (mouse pointer, as on a desktop or stylus). */
async function swipe(page: Page, el: Locator, dx: number, dy: number) {
  await expect(el).toBeVisible();
  // Wait for the card to settle (it springs back / slides in after the previous swipe).
  let box = await el.boundingBox();
  await expect.poll(async () => {
    const b = await el.boundingBox();
    const same = !!b && !!box && Math.abs(b.x - box.x) < 1 && Math.abs(b.y - box.y) < 1;
    box = b;
    return same;
  }, { intervals: [50] }).toBe(true);
  if (!box) throw new Error("swipe target has no box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
  await page.mouse.up();
}

test.describe("Cards", () => {
  test.setTimeout(120_000);

  test("review answers two or more card types and the banner explains why", async ({ page }) => {
    const errors = watchErrors(page);
    await seedStarterDeck(page);
    const TYPE = /^(Meaning|Listening|Cloze|Tones|Say it|Pattern|Register|Fast speech)$/;
    const banner = page.getByRole("status").filter({ hasText: /✓ Right|✗ Not quite/ });

    /** Answer the card on screen, check the banner's why, rate it; returns the card type. */
    const answerOne = async () => {
      await expect(page.getByRole("progressbar", { name: "Session progress" })).toBeVisible({ timeout: 30_000 });
      const type = await page.getByText(TYPE).first().innerText();
      for (let i = 0; i < 6 && !(await banner.isVisible()); i++) {
        if ((await cardStep(page)) === "none") await expect(banner.or(page.getByRole("textbox", { name: "Your answer" }))).toBeVisible();
      }
      await expect(banner).toBeVisible();
      // Verdict, the answer, and a one-line why that is a real sentence.
      await expect(banner.locator("p").last()).toHaveText(/\w.{8,}/);
      await expect(page.getByRole("group", { name: "Rate your recall" })).toBeVisible();
      await cardStep(page, "Good");
      return type;
    };

    const types = new Set<string>();
    // A fresh deck introduces one card per note (Meaning first) in the main review...
    await page.getByRole("link", { name: /Start review|Practice ahead/ }).click();
    await expect(page).toHaveURL(/\/cards\/review/);
    types.add(await answerOne());
    types.add(await answerOne());
    // ...so drill other skills from the hub: tones (pick per syllable) and cloze/listening (typed).
    for (const drill of [/Tones/, /Listening/]) {
      await page.goto("/cards");
      await page.getByRole("link", { name: drill }).click();
      await expect(page).toHaveURL(/type=/);
      types.add(await answerOne());
    }
    expect([...types].length, `card types answered: ${[...types].join(", ")}`).toBeGreaterThanOrEqual(2);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Rip Through: pointer swipes raise the combo", async ({ page }) => {
    const errors = watchErrors(page);
    await seedStarterDeck(page);
    await page.goto("/cards/rip");
    const combo = page.getByLabel(/^Combo \d+$/);
    await expect(combo).toHaveAccessibleName("Combo 0", { timeout: 30_000 });
    const card = page.getByText("Tap to flip").locator("xpath=ancestor::div[contains(@class,'touch-none')]");
    for (let n = 1; n <= 3; n++) {
      await closeSheet(page);
      await expect(card).toBeVisible();
      await swipe(page, card, 170, 0); // right = got it (past the 28% threshold, inside the viewport)
      await expect(combo).toHaveAccessibleName(`Combo ${n}`);
    }
    // A left swipe (missed) resets the combo.
    await closeSheet(page);
    await swipe(page, card, -170, 0);
    await expect(combo).toHaveAccessibleName("Combo 0");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Sort the Pile imports the synthetic Pleco fixture, triages and counts", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/cards");
    await page.getByRole("link", { name: /Import from Pleco|Sort the Pile/ }).click();
    await expect(page).toHaveURL(/\/onboarding\/sort/);
    await page.getByLabel("Pleco export file").setInputFiles(FIXTURE);
    await expect(page.getByText(/^\d+ words in sample\.xml$/)).toBeVisible();
    await page.getByRole("button", { name: "Start the 40-word estimate" }).click();

    // Estimate: answer every sampled word by word (not by order, the sample is shuffled):
    // "know it" only for 一. With this fixture that leaves one word in the triage band.
    const sortBtn = page.getByRole("button", { name: "Sort the pile" });
    const asked = page.getByText("Do you know this word?").locator("xpath=following-sibling::span[@lang='zh-CN'][1]");
    for (let i = 0; i < 60; i++) {
      await expect(asked.or(sortBtn)).toBeVisible();
      if (await sortBtn.isVisible()) break;
      const w = (await asked.innerText()).trim();
      await page.getByRole("button", { name: w === "一" ? "Know it" : "Not sure / no" }).click();
      await expect(asked.filter({ hasText: new RegExp(`^${w}$`) })).toBeHidden();
    }
    await sortBtn.click();

    // Triage: the fixture leaves a small middle band to sort. Swipe each word (the first
    // with a real pointer drag, the rest with the buttons), up to three.
    const keptLine = page.getByText(/\d+ kept for cards/);
    const done = page.getByRole("heading", { name: /You know about [\d,]+ words?\./ });
    await expect(keptLine.or(done)).toBeVisible({ timeout: 30_000 });
    let kept = 0;
    let swiped = 0;
    const moves = ["left", "up", "right"] as const;
    for (const m of moves) {
      const word = page.locator("div.touch-none").filter({ has: page.locator('[lang="zh-CN"]') });
      if (await done.isVisible() || await page.getByText(/· 0 left in the pile/).isVisible()) break;
      await expect(word.or(done)).toBeVisible();
      if (await done.isVisible()) break;
      const before = await keptLine.innerText();
      if (swiped === 0) await swipe(page, word, -170, 0);
      else await page.getByRole("button", { name: m === "up" ? "↑ Fuzzy" : "Know it cold →" }).click();
      swiped++;
      if (m !== "right") kept++;
      // Each swipe updates the counts, or (last word) moves on to the end screen.
      await expect(done.or(keptLine.filter({ hasNotText: before }))).toBeVisible();
    }
    expect(swiped, "words triaged").toBeGreaterThan(0);
    if (!(await done.isVisible())) {
      await expect(keptLine).toContainText(`${kept} kept for cards`);
      await page.getByRole("button", { name: "I'm done sorting" }).click();
    }
    await expect(done).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(new RegExp(`^${kept} queued\\. Up to \\d+ new a day\\.$`))).toBeVisible();
    await expect(page.getByRole("link", { name: "Start reviewing" })).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
