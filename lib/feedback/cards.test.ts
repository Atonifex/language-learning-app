/** Upgrade Report → card factory mapping, end to end on fake-indexeddb. */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import type { UpgradePriority } from "@/lib/schemas";
import { makeCardsFromPriorities, prioritiesToNoteItems } from "./cards";

const p: UpgradePriority = {
  said: "我是坐高铁来了。", corrected: "我是坐高铁来的。", natural: "我是坐高铁来的。", advanced: "我之所以坐高铁来，是因为比飞机方便。",
  why: "For details of a past event use 是…的.", category: "grammar", pattern_id: "shide",
};

describe("Upgrade Report cards", () => {
  beforeEach(() => { _useTestDb(`cards-${Math.random()}`); });

  it("maps a priority to a sentence note plus its pattern note", () => {
    const items = prioritiesToNoteItems([p]);
    expect(items.map((i) => i.kind)).toEqual(["sentence", "pattern"]);
    expect(items[0]!.zh).toBe("我是坐高铁来的。");
    expect(items[1]!.zh).toBe("是…的");
  });

  it("creates notes and cards through the factory, deduped on repeat", async () => {
    const first = await makeCardsFromPriorities([p]);
    expect(first.created).toHaveLength(2);
    expect(first.cards).toBeGreaterThan(0);
    const again = await makeCardsFromPriorities([p]);
    expect(again.created).toHaveLength(0);
    expect(await db().notes.count()).toBe(2);
  });
});
