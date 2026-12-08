/**
 * Story: /story → Meet the Family, chapter 1, played to the cliffhanger, the chapter's
 * Upgrade Report and the next-chapter tease. Covers a choice and a speak beat (typed),
 * and a reload mid-chapter that resumes on the same beat.
 */
import { expect, test, type Page } from "@playwright/test";
import { storyStep, watchErrors } from "./helpers";

async function openChapterOne(page: Page) {
  await page.goto("/story");
  await expect(page.getByTestId("story-library")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("story-meet-the-family").click();
  await expect(page).toHaveURL(/\/story\/meet-the-family/);
  const player = page.getByTestId("story-player");
  await expect(player).toBeVisible({ timeout: 30_000 });
  await expect(player.getByRole("heading", { level: 1 })).toContainText("第1章");
  return player;
}

const progress = (page: Page) => page.getByRole("progressbar", { name: "Chapter progress" });

test.describe("Story", () => {
  test.setTimeout(180_000);

  test("Meet the Family ch. 1: choice, typed speak beat, cliffhanger, Upgrade Report, next-chapter tease", async ({ page }) => {
    const errors = watchErrors(page);
    const player = await openChapterOne(page);
    const did = new Set<string>();
    const cliff = player.getByTestId("cliffhanger");
    for (let i = 0; i < 200 && !(await player.getByTestId("chapter-end").isVisible()); i++) {
      const r = await storyStep(page, player);
      if (r) did.add(r);
      else await expect(player.getByTestId("beat-next").or(player.getByTestId("beat-more")).or(player.getByTestId("choice-option")).or(player.getByRole("textbox", { name: "Your answer" })).or(player.getByTestId("challenge")).or(player.getByTestId("chapter-end")).first()).toBeVisible();
      if (await cliff.isVisible()) did.add("cliffhanger");
    }
    expect([...did]).toEqual(expect.arrayContaining(["choice", "speak", "cliffhanger"]));

    const end = player.getByTestId("chapter-end");
    await expect(end).toBeVisible();
    await expect(end.getByRole("heading", { name: "Chapter 1 complete" })).toBeVisible();
    // The chapter's Upgrade Report is built from the lines typed in the speak beats.
    await expect(end.getByTestId("upgrade-report")).toBeVisible({ timeout: 30_000 });
    await expect(end.getByTestId("upgrade-report")).toContainText(/\S/);
    // Tease: the Narrator's chapter-end card and the way into chapter 2.
    await expect(end.getByTestId("narrator")).toBeVisible();
    await expect(end.getByTestId("narrator")).toContainText(/\S/);
    await expect(end.getByTestId("next-chapter")).toHaveText(/Next chapter/);
    await end.getByTestId("next-chapter").click();
    await expect(player.getByRole("heading", { level: 1 })).toContainText("第2章");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("reload mid-chapter resumes on the same beat", async ({ page }) => {
    const errors = watchErrors(page);
    const player = await openChapterOne(page);
    // Play until past the first choice, stopping on a beat boundary.
    let choseOnce = false;
    for (let i = 0, last: string | null = null; i < 80 && !(choseOnce && last === "next"); i++) {
      last = await storyStep(page, player);
      if (last === "choice") choseOnce = true;
    }
    expect(choseOnce).toBe(true);
    const value = await progress(page).getAttribute("aria-valuenow");
    const chosen = await player.getByText(/^✓ /).first().innerText();
    const tail = (await player.innerText()).replace(/\s+/g, " ").slice(-200);

    await page.reload();
    await expect(player).toBeVisible({ timeout: 30_000 });
    await expect(progress(page)).toHaveAttribute("aria-valuenow", value!);
    await expect(player.getByText(/^✓ /).first()).toHaveText(chosen);
    await expect.poll(async () => (await player.innerText()).replace(/\s+/g, " ").slice(-200)).toBe(tail);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
