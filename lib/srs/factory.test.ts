/** Card factory: dedupe by note key, merge into existing notes, card types, idempotent cards. */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import { cardTypesFor, createNotesFromItems, dedupeKey, ensureCards, notesFromStarred, type NoteItem } from "./factory";

let n = 0;
beforeEach(() => { _useTestDb(`factory-${n++}`); });

const word = (zh: string, en = "x", extra: Partial<NoteItem> = {}): NoteItem => ({ kind: "word", zh, en, ...extra });

describe("dedupeKey", () => {
  it("normalises punctuation and keys patterns by id", () => {
    expect(dedupeKey({ kind: "chunk", zh: "你好！" })).toBe(dedupeKey({ kind: "word", zh: "你好" }));
    expect(dedupeKey({ kind: "pattern", zh: "既然…就…", patternId: "jiranjiu" })).toBe("zh:pattern:jiranjiu");
  });
});

describe("cardTypesFor", () => {
  it("gives words comprehension cards, cloze only with a usable sentence, tone for 2-char words", () => {
    const base = { zh: "机场", en: "airport", sentences: [] as { zh: string; en: string }[] };
    expect(cardTypesFor({ kind: "word", payload: base })).toEqual(["recognition", "listening", "tone"]);
    expect(cardTypesFor({ kind: "word", payload: { ...base, sentences: [{ zh: "我去机场接你。", en: "I'll pick you up at the airport." }] } })).toContain("cloze");
    expect(cardTypesFor({ kind: "word", payload: { ...base, sentences: [{ zh: "他到了。", en: "He arrived." }] } })).not.toContain("cloze");
  });
  it("gives patterns production cards", () => {
    expect(cardTypesFor({ kind: "pattern", payload: { zh: "既然…就…", en: "since", sentences: [{ zh: "既然来了就吃吧", en: "x" }], patternId: "p" } })).toEqual(["pattern", "cloze", "say_it"]);
  });
});

describe("createNotesFromItems", () => {
  it("creates notes and cards, deduping within the batch", async () => {
    const r = await createNotesFromItems([word("机场", "airport"), word("机场！", "airport"), word("女儿", "daughter")], "pleco");
    expect(r.created).toHaveLength(2);
    expect(r.skipped).toBe(1);
    expect(await db().notes.count()).toBe(2);
    expect(await db().cards.count()).toBe(r.cards);
    expect(r.cards).toBe(6); // recognition + listening + tone for each
  });

  it("dedupes against existing notes and merges new sentences (adding a cloze card)", async () => {
    await createNotesFromItems([word("机场", "airport")], "pleco");
    const r = await createNotesFromItems([word("机场", "airport", { sentences: [{ zh: "我去机场接你。", en: "I'll pick you up at the airport." }], tags: ["travel"] })], "upgrade_report");
    expect(r.created).toHaveLength(0);
    expect(r.merged).toHaveLength(1);
    const note = (await db().notes.toArray())[0]!;
    expect(note.source).toBe("pleco");
    expect(note.tags).toContain("travel");
    expect(note.payload.sentences).toHaveLength(1);
    expect((await db().cards.toArray()).map((c) => c.cardType).sort()).toEqual(["cloze", "listening", "recognition", "tone"]);
  });

  it("skips exact repeats and empty items", async () => {
    await createNotesFromItems([word("机场", "airport")], "pleco");
    const r = await createNotesFromItems([word("机场", "airport"), word("", "nothing"), word("桌子", "")], "error_log");
    expect(r.created).toHaveLength(0);
    expect(r.skipped).toBe(3);
  });

  it("ensureCards is idempotent", async () => {
    const r = await createNotesFromItems([word("机场", "airport")], "pleco");
    expect(await ensureCards(r.created[0]!)).toBe(0);
  });

  it("turns starred lexicon words into notes once", async () => {
    await db().lexicon.put({ zh: "火锅", en: "hotpot", status: "learning", source: "story", tags: ["starred"], updatedAt: "" });
    const r = await notesFromStarred();
    expect(r.created).toHaveLength(1);
    expect((await notesFromStarred()).created).toHaveLength(0);
    expect((await db().lexicon.get("火锅"))!.tags).toContain("carded");
  });
});
