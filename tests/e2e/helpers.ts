/**
 * Shared helpers for the flow specs: seeding, card answering, story beat driving and
 * an error watcher. Every helper waits on UI state (never fixed sleeps).
 */
import { expect, type Locator, type Page } from "@playwright/test";

/** Collect page errors and React/hydration console errors for a test. */
export function watchErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|Minified React error|Uncaught/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`);
  });
  return problems;
}

export async function visible(l: Locator) {
  return l.first().isVisible().catch(() => false);
}

/** Seed the starter deck on /cards (a fresh browser context has no cards). */
export async function seedStarterDeck(page: Page) {
  await page.goto("/cards");
  const notes = page.getByText(/^\d+ notes/);
  await expect(notes).toBeVisible({ timeout: 30_000 });
  const seed = page.getByRole("button", { name: /starter deck/i });
  if (await visible(seed)) {
    await seed.click();
    await expect(page.getByText(/^[1-9]\d* notes/)).toBeVisible({ timeout: 30_000 });
  }
}

/** Close a reward sheet (surprise chest) if one is open. Returns true if it closed one. */
export async function closeSheet(page: Page) {
  const dlg = page.getByRole("dialog");
  if (await visible(dlg)) {
    const keep = dlg.getByRole("button", { name: /Keep going|Close/ });
    if (await visible(keep)) await keep.first().click();
    else await page.keyboard.press("Escape");
    await expect(dlg).toBeHidden();
    return true;
  }
  return false;
}

export type CardStep = "dialog" | "rated" | "typed" | "tones" | "dont-know" | "switch-to-type" | "choice" | "none";

/**
 * Do one thing on the current review card: rate it if answered, else answer it in the
 * cheapest way its type allows (typed answer, tone pick, "I don't know", or a choice).
 */
export async function cardStep(page: Page, rating: "Again" | "Hard" | "Good" | "Easy" = "Good"): Promise<CardStep> {
  if (await closeSheet(page)) return "dialog";
  const rate = page.getByRole("group", { name: "Rate your recall" });
  if (await visible(rate)) {
    const idx = { Again: 0, Hard: 1, Good: 2, Easy: 3 }[rating];
    const btn = rate.getByRole("button").nth(idx);
    if (await btn.isEnabled()) { await btn.click(); await expect(rate).toBeHidden({ timeout: 15_000 }).catch(() => undefined); }
    return "rated";
  }
  const input = page.getByRole("textbox", { name: "Your answer" });
  if (await visible(input) && await input.first().isEnabled()) {
    await input.first().fill("我不知道");
    await page.getByRole("button", { name: /^Check$/ }).first().click();
    return "typed";
  }
  const tones = page.getByRole("radiogroup", { name: /^Tone of/ });
  if (await visible(tones)) {
    const n = await tones.count();
    for (let i = 0; i < n; i++) await tones.nth(i).getByRole("radio").first().click();
    await page.getByRole("button", { name: "Check tones" }).click();
    return "tones";
  }
  const dunno = page.getByRole("button", { name: "I don't know" });
  if (await visible(dunno)) { await dunno.click(); return "dont-know"; }
  const typeInstead = page.getByRole("button", { name: /Type (what you hear|it) instead/ });
  if (await visible(typeInstead)) { await typeInstead.first().click(); return "switch-to-type"; }
  return "none";
}

/**
 * Advance the active story beat by one action. Returns a label for what it did, or
 * null when nothing actionable is on screen yet (the caller waits and retries).
 */
export async function storyStep(page: Page, scope: Locator, speakText = "叔叔阿姨好，我是Ivan，很高兴认识你们。"): Promise<string | null> {
  if (await closeSheet(page)) return "dialog";
  const click = async (l: Locator) => { if (await visible(l) && await l.first().isEnabled()) { await l.first().click(); return true; } return false; };
  if (await click(scope.getByTestId("beat-more"))) return "more";
  if (await click(scope.getByTestId("choice-option"))) return "choice";
  // Speak beat: type the line (no microphone needed).
  const speak = scope.getByRole("textbox", { name: "Your answer" });
  if (await visible(speak) && await speak.first().isEnabled()) {
    await speak.first().fill(speakText);
    await scope.getByRole("button", { name: /^(Say it|Send)$/ }).first().click();
    return "speak";
  }
  // Mini-game (multiple choice): pick the first option, then Next/See results/Continue.
  const game = scope.getByTestId("challenge");
  if (await visible(game)) {
    if (await click(game.getByRole("button", { name: /^(Next ▸|See results|Continue ▸)$/ }))) return "game-next";
    const opts = game.locator("button.min-h-12:not([disabled])");
    if (await click(opts)) return "game-pick";
  }
  if (await click(scope.getByTestId("beat-next"))) return "next";
  return null;
}

/** Read an IndexedDB store from the page (database "primer"). */
export async function idbGetAll<T = unknown>(page: Page, store: string): Promise<T[]> {
  return page.evaluate((s) => new Promise<T[]>((resolve, reject) => {
    const r = indexedDB.open("primer");
    r.onsuccess = () => {
      const tx = r.result.transaction(s, "readonly");
      const q = tx.objectStore(s).getAll();
      q.onsuccess = () => resolve(q.result as T[]);
      q.onerror = () => reject(q.error);
    };
    r.onerror = () => reject(r.error);
  }), store);
}
