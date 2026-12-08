/** Card answers that fix a logged habit count as correct uses of it. */
import { beforeEach, describe, expect, it } from "vitest";
import type { FeedbackItem, UpgradePriority } from "@/lib/schemas";
import { _useTestDb, db, localWrite } from "@/lib/local/db";
import { applyError } from "./error-log";
import { prioritiesToNoteItems } from "./cards";
import { recordCardSuccess, successKeysForNote } from "./card-success";
import { errorSignature } from "./signature";

const priority: UpgradePriority = { said: "他跑的很快。", corrected: "他跑得很快。", natural: "他跑得很快。", why: "Use 得 after a verb.", category: "grammar" };
const asItem = (p: UpgradePriority): FeedbackItem => ({ category: p.category, severity: 2, original: p.said, corrected: p.corrected, natural: p.natural, explanation_en: p.why, pattern_id: p.pattern_id, confidence: 0.8, acceptable_variants: [] });

describe("successKeysForNote", () => {
  it("reads the err: tag written by the Upgrade Report card factory", () => {
    const [n] = prioritiesToNoteItems([priority]);
    const keys = successKeysForNote({ tags: n!.tags ?? [], payload: { zh: n!.zh, en: n!.en, usageNote: n!.usageNote, sentences: [] } });
    // The same key the error log uses for the report item.
    expect(keys).toEqual([errorSignature(asItem(priority))]);
  });

  it("uses payload.patternId for pattern cards", () => {
    expect(successKeysForNote({ tags: [], payload: { zh: "既然…就…", en: "since", patternId: "jiranjiu", sentences: [] } })).toEqual(["pattern:jiranjiu"]);
  });

  it("rebuilds the key for older Upgrade Report notes without the tag", () => {
    const keys = successKeysForNote({ tags: ["upgrade", "grammar"], payload: { zh: "他跑得很快。", en: "why", usageNote: "You said: 他跑的很快。", sentences: [] } });
    expect(keys).toEqual(["grammar:的>得"]);
  });

  it("returns nothing for ordinary vocabulary", () => {
    expect(successKeysForNote({ tags: ["pleco"], payload: { zh: "机场", en: "airport", sentences: [] } })).toEqual([]);
  });
});

describe("recordCardSuccess", () => {
  beforeEach(() => { _useTestDb(`card-success-${Math.random()}`); });

  it("bumps the matching error-log entry", async () => {
    await localWrite("errorLog", applyError(undefined, asItem(priority), new Date("2026-12-01T00:00:00Z")));
    const [n] = prioritiesToNoteItems([priority]);
    await recordCardSuccess({ tags: n!.tags ?? [], payload: { zh: n!.zh, en: n!.en, sentences: [] } });
    expect((await db().errorLog.toArray())[0]?.hitsSinceLastError).toBe(1);
  });
});
