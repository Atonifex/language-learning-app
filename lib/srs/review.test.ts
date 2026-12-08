/** recordReview: persistence, review logs with before/after, leech suspend, daily caps via the queue. */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import { createNotesFromItems } from "./factory";
import { buildReviewQueue, getDueCount } from "./queue";
import { recordReview, todayStats } from "./review";

let n = 0;
beforeEach(() => { _useTestDb(`review-${n++}`); });

describe("recordReview", () => {
  it("updates the card, denormalises due and logs before/after", async () => {
    await createNotesFromItems([{ kind: "word", zh: "机场", en: "airport" }], "pleco");
    const card = (await db().cards.toArray()).find((c) => c.cardType === "recognition")!;
    const now = new Date();
    const out = await recordReview({ card, rating: 3, suggestedRating: 4, responseMs: 2100, now });
    const saved = await db().cards.get(card.id);
    expect(saved!.due).toBe(saved!.fsrs.due);
    expect(saved!.fsrs.reps).toBe(1);
    const logs = await db().reviewLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ rating: 3, suggestedRating: 4, responseMs: 2100 });
    expect(logs[0]!.before.state).toBe(0);
    expect(logs[0]!.after).toEqual(out.card.fsrs);
    const stats = await todayStats(now);
    expect(stats.newIntroduced).toBe(1);
    expect(stats.notesIntroduced.has(card.noteId)).toBe(true);
  });

  it("suspends and flags a leech at 8 lapses", async () => {
    await createNotesFromItems([{ kind: "word", zh: "谈判", en: "negotiate" }], "pleco");
    let card = (await db().cards.toArray())[0]!;
    card = { ...card, fsrs: { ...card.fsrs, state: 2, lapses: 7, stability: 3, difficulty: 8, reps: 20, scheduled_days: 3, last_review: new Date(Date.now() - 3 * 86_400_000).toISOString() } };
    const out = await recordReview({ card, rating: 1, responseMs: 4000 });
    expect(out.leechNow).toBe(true);
    const saved = await db().cards.get(card.id);
    expect(saved).toMatchObject({ suspended: true, leech: true });
  });
});

describe("queue caps", () => {
  it("respects the new-cards-per-day cap and one card per note", async () => {
    await createNotesFromItems(Array.from({ length: 30 }, (_, i) => ({ kind: "word" as const, zh: `词${String.fromCharCode(0x4e00 + i)}`, en: `w${i}` })), "pleco");
    const q = await buildReviewQueue();
    expect(q).toHaveLength(15);
    expect(new Set(q.map((x) => x.note.id)).size).toBe(15);
    expect((await getDueCount()).fresh).toBe(15);
    // After introducing 5 today, only 10 remain.
    for (const it of q.slice(0, 5)) await recordReview({ card: it.card, rating: 3, responseMs: 3000 });
    expect((await getDueCount()).fresh).toBe(10);
  });
  it("fits a queue into minutes", async () => {
    await createNotesFromItems(Array.from({ length: 30 }, (_, i) => ({ kind: "word" as const, zh: `字${String.fromCharCode(0x4e00 + i)}`, en: `w${i}` })), "pleco");
    expect(await buildReviewQueue({ minutes: 1 })).toHaveLength(10);
    expect(await buildReviewQueue({ limit: 3 })).toHaveLength(3);
  });
});
