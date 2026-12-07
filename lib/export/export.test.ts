// Export format tests: RFC 4180 CSV escaping, BOM, column layout and the JSON bundle
// covering every IndexedDB table (with audio blobs reduced to their size).
import { describe, expect, it } from "vitest";
import { _useTestDb, newId } from "@/lib/local/db";
import type { Note, ReviewLog } from "@/lib/schemas";
import { csvField, exportAllJson, exportFileName, notesCsv, reviewLogsCsv, toCsv } from "./export";

const fsrs = (o: Partial<ReviewLog["before"]> = {}) => ({ due: "2026-12-08T00:00:00.000Z", stability: 1.5, difficulty: 5, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 1, lapses: 0, state: 1, ...o });

describe("csv", () => {
  it("escapes commas, quotes and newlines", () => {
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField('say "你好"')).toBe('"say ""你好"""');
    expect(csvField("line1\nline2")).toBe('"line1\nline2"');
    expect(csvField(null)).toBe("");
    expect(csvField(3)).toBe("3");
    expect(csvField({ a: 1 })).toBe('"{""a"":1}"');
  });
  it("writes a BOM, a header and CRLF rows", () => {
    const out = toCsv([{ x: 1 }, { x: 2 }], [{ header: "x", get: (r) => r.x }]);
    expect(out).toBe("﻿x\r\n1\r\n2\r\n");
  });
  it("exports notes with Chinese intact", () => {
    const note: Note = { id: "n1", lang: "zh", kind: "word", payload: { zh: "既然", pinyin: "jìrán", en: "since, now that", sentences: [] }, source: "pleco", tags: ["hsk4", "starred"], hsk: 4, createdAt: "2026-12-07T00:00:00.000Z" };
    const lines = notesCsv([note]).slice(1).split("\r\n");
    expect(lines[0]).toBe("id,lang,kind,zh,pinyin,en,pattern_id,source,source_ref,hsk,tags,created_at");
    expect(lines[1]).toBe('n1,zh,word,既然,jìrán,"since, now that",,pleco,,4,hsk4 starred,2026-12-07T00:00:00.000Z');
  });
  it("exports review logs sorted by time in optimizer-friendly columns", () => {
    const mk = (id: string, at: string, rating: 1 | 2 | 3 | 4): ReviewLog => ({ id, cardId: "c1", rating, responseMs: 1200, reviewedAt: at, before: fsrs(), after: fsrs({ stability: 3 }) });
    const lines = reviewLogsCsv([mk("r2", "2026-12-07T10:00:00Z", 3), mk("r1", "2026-12-06T10:00:00Z", 1)]).slice(1).split("\r\n");
    expect(lines[0]!.split(",").slice(0, 4)).toEqual(["review_id", "card_id", "review_time", "review_rating"]);
    expect(lines[1]!.startsWith("r1,c1,2026-12-06T10:00:00Z,1,")).toBe(true);
    expect(lines[2]!.startsWith("r2,")).toBe(true);
  });
  it("names files with the date", () => {
    expect(exportFileName("notes", "csv", new Date("2026-12-07T12:00:00Z"))).toBe("primer-notes-2026-12-07.csv");
  });
});

describe("exportAllJson", () => {
  it("includes every table and strips audio blobs", async () => {
    const d = _useTestDb(`export-${newId()}`);
    await d.kv.put({ key: "a", value: 1 });
    await d.audio.put({ key: "clip1", blob: new Blob(["abcd"]), mime: "audio/wav", createdAt: "2026-12-07T00:00:00Z" });
    const bundle = await exportAllJson(d, new Date("2026-12-07T00:00:00Z"));
    expect(bundle.app).toBe("primer");
    expect(Object.keys(bundle.tables).sort()).toEqual(d.tables.map((t) => t.name).sort());
    expect(bundle.tables.kv).toEqual([{ key: "a", value: 1 }]);
    // fake-indexeddb under jsdom can't structured-clone a Blob, so only the shape is checked here.
    expect(bundle.tables.audio).toEqual([{ key: "clip1", mime: "audio/wav", createdAt: "2026-12-07T00:00:00Z", bytes: expect.any(Number) }]);
    expect(() => JSON.stringify(bundle)).not.toThrow();
  });
});
