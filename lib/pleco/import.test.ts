/** Sort the Pile persistence: import → estimate → swipe → summary, resumable state. */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import { applySwipe, finishEstimate, importParsed, loadState, summary, upcoming } from "./import";
import { parsePleco } from "./parse";

let n = 0;
beforeEach(() => { _useTestDb(`pleco-import-${n++}`); });

const xml = fs.readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures/pleco/sample.xml"), "utf8");

describe("Sort the Pile flow", () => {
  it("imports into the lexicon, dedupes against settled words, and resumes", async () => {
    await db().lexicon.put({ zh: "一", status: "known", source: "placement", updatedAt: "" });
    const r = parsePleco(xml);
    const s = await importParsed(r.cards, { fileName: "sample.xml", stats: r.stats }, 3);
    expect(s.phase).toBe("estimate");
    expect(s.alreadyKnown).toBe(1);
    expect(s.pileSize).toBe(4);
    expect((await db().lexicon.get("妈妈"))!.plecoHistory).toMatchObject({ correct: 3 });
    expect((await db().lexicon.get("一"))!.status).toBe("known"); // untouched
    expect((await loadState()).phase).toBe("estimate");
    expect(s.sample.length).toBeGreaterThan(0);
  });

  it("estimates, then swipes create notes for kept words only", async () => {
    const r = parsePleco(xml);
    let s = await importParsed(r.cards, { fileName: "sample.xml", stats: r.stats }, 3);
    // No answers: every level defaults to 0.5, so words land in triage unless their
    // Pleco history moves them (谈判 was failed twice → later).
    s = await finishEstimate(s, {});
    expect(s.phase).toBe("triage");
    expect(s.later).toBe(1);
    const total = s.queue.length + s.autoKnown + s.later;
    expect(total).toBe(5);
    // Relevance: family/travel words first.
    const first = await upcoming(s, 10);
    expect(first.length).toBe(s.queue.length);
    for (const [i, e] of first.entries()) s = await applySwipe(s, e, i % 2 === 0 ? "left" : "down");
    expect(s.phase).toBe("done");
    const notes = await db().notes.toArray();
    expect(first.length).toBe(4);
    expect(notes.length).toBe(Math.ceil(first.length / 2));
    expect(notes.every((x) => x.source === "pleco" && x.tags.includes("pleco"))).toBe(true);
    const sum = await summary(s);
    expect(sum.queued).toBe(notes.length);
  });
});

describe("empty triage band", () => {
  it("goes straight to done when nothing needs sorting", async () => {
    const r = parsePleco(xml);
    let s = await importParsed(r.cards, { fileName: "sample.xml", stats: r.stats }, 3);
    s = await finishEstimate(s, Object.fromEntries(s.sample.map((zh) => [zh, false])));
    expect(s.queue).toHaveLength(0);
    expect(s.phase).toBe("done");
  });
});
