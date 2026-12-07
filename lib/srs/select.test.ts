/** Daily caps, review prioritisation, sibling spacing and interleaving. */
import { describe, expect, it } from "vitest";
import type { LocalCard } from "@/lib/local/db";
import type { CardType } from "@/lib/schemas";
import { addDays, newState } from "./fsrs";
import { fitToMinutes, interleave, mixNew, REVIEW_SOFT_CAP, selectForToday } from "./select";

const NOW = new Date("2026-12-07T12:00:00Z");

function card(id: string, noteId: string, cardType: CardType, kind: "new" | "review" | "learning", dueDaysAgo = 0, stability = 5): LocalCard {
  const base = newState(addDays(NOW, -30));
  const due = addDays(NOW, -dueDaysAgo).toISOString();
  const fsrs = kind === "new" ? { ...base, due } : { ...base, state: kind === "review" ? 2 : 1, stability, difficulty: 5, reps: 3, scheduled_days: 5, last_review: addDays(NOW, -dueDaysAgo - 5).toISOString(), due };
  return { id, noteId, cardType, fsrs, due, suspended: false, leech: false, createdAt: `2026-12-01T00:00:${id.padStart(2, "0").slice(-2)}Z` };
}

describe("selectForToday", () => {
  it("caps new cards per day and subtracts those already introduced", () => {
    const cards = Array.from({ length: 40 }, (_, i) => card(String(i), `n${i}`, "recognition", "new"));
    expect(selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 0, reviewsDoneToday: 0 }).fresh).toHaveLength(15);
    expect(selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 10, reviewsDoneToday: 0 }).fresh).toHaveLength(5);
    expect(selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 20, reviewsDoneToday: 0 }).fresh).toHaveLength(0);
  });

  it("introduces at most one card per note per day", () => {
    const cards = [card("1", "a", "recognition", "new"), card("2", "a", "listening", "new"), card("3", "b", "recognition", "new")];
    const sel = selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 0, reviewsDoneToday: 0 });
    expect(sel.fresh.map((c) => c.id)).toEqual(["1", "3"]);
    const blocked = selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 1, reviewsDoneToday: 0, notesIntroducedToday: new Set(["a"]) });
    expect(blocked.fresh.map((c) => c.id)).toEqual(["3"]);
  });

  it("soft-caps reviews at 150/day, most-at-risk first", () => {
    const cards = Array.from({ length: 200 }, (_, i) => card(String(i), `n${i}`, "recognition", "review", i % 30, 2 + (i % 7)));
    const sel = selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 0, reviewsDoneToday: 0 });
    expect(sel.reviews).toHaveLength(REVIEW_SOFT_CAP);
    expect(sel.dueTotal).toBe(200);
    const later = selectForToday({ cards, now: NOW, newPerDay: 15, newIntroducedToday: 0, reviewsDoneToday: 140 });
    expect(later.reviews).toHaveLength(10);
  });

  it("puts learning cards first, then the lowest retrievability", () => {
    const cards = [card("1", "a", "recognition", "review", 1, 30), card("2", "b", "recognition", "review", 20, 2), card("3", "c", "cloze", "learning", 0)];
    const sel = selectForToday({ cards, now: NOW, newPerDay: 0, newIntroducedToday: 0, reviewsDoneToday: 0 });
    expect(sel.reviews.map((c) => c.id)).toEqual(["3", "2", "1"]);
  });

  it("skips suspended cards and cards not yet due", () => {
    const s = { ...card("1", "a", "recognition", "review", 2), suspended: true };
    const future = card("2", "b", "recognition", "review", -3);
    expect(selectForToday({ cards: [s, future], now: NOW, newPerDay: 15, newIntroducedToday: 0, reviewsDoneToday: 0 }).reviews).toHaveLength(0);
  });
});

describe("ordering", () => {
  it("interleaves types and never puts siblings back to back", () => {
    const items = [
      { card: { cardType: "recognition" as CardType, noteId: "a" } },
      { card: { cardType: "recognition" as CardType, noteId: "b" } },
      { card: { cardType: "listening" as CardType, noteId: "a" } },
      { card: { cardType: "cloze" as CardType, noteId: "c" } },
    ];
    const out = interleave(items);
    for (let i = 1; i < out.length; i++) expect(out[i]!.card.noteId).not.toBe(out[i - 1]!.card.noteId);
    expect(out[0]!.card.cardType).not.toBe(out[1]!.card.cardType);
  });
  it("spreads new cards through the reviews", () => {
    expect(mixNew<number | string>([1, 2, 3, 4], ["a", "b"])).toEqual([1, 2, "a", 3, 4, "b"]);
    expect(mixNew([], ["a"])).toEqual(["a"]);
  });
  it("fits a queue into the minutes available", () => {
    const items = Array.from({ length: 50 }, () => ({ card: { cardType: "recognition" as CardType } }));
    expect(fitToMinutes(items, 1)).toHaveLength(10); // 6 s each
  });
});
