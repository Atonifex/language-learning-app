// Life Hook debriefs: only past, not-yet-debriefed hooks; question in Chinese;
// answering closes the hook.
import { describe, expect, it } from "vitest";
import { _useTestDb, db, newId, type LifeHook } from "@/lib/local/db";
import { pendingLifeHookDebriefs, recordDebrief, selectPendingDebriefs } from "./lifehooks";

const hook = (id: string, date: string, status: LifeHook["status"] = "rehearsed"): LifeHook => ({ id, event: "周日和她爸妈视频通话。我有点紧张", date, status, createdAt: "2026-12-01T00:00:00Z" });

describe("life hook debriefs", () => {
  it("selects only past hooks that aren't debriefed, newest first", () => {
    const out = selectPendingDebriefs([hook("a", "2026-12-05"), hook("b", "2026-12-07"), hook("c", "2026-12-06", "debriefed"), hook("d", "2026-12-08"), hook("e", "Sunday")], "2026-12-07");
    expect(out.map((d) => d.hook.id)).toEqual(["a"]);
    expect(out[0]!.daysAgo).toBe(2);
    expect(out[0]!.question.zh).toContain("怎么样了");
    expect(out[0]!.question.zh).toContain("周日和她爸妈视频通话");
    expect(out[0]!.question.zh).not.toContain("紧张"); // only the first sentence of the event
  });
  it("records the answer and stops asking", async () => {
    _useTestDb(`lh-${newId()}`);
    await db().lifeHooks.put(hook("x", "2026-12-01"));
    expect(await pendingLifeHookDebriefs(new Date("2026-12-07T12:00:00"))).toHaveLength(1);
    const att = await recordDebrief((await db().lifeHooks.get("x"))!, "挺顺利的，她爸爸还跟我开玩笑。");
    expect(att.ref).toBe("lifehook:x");
    expect(await pendingLifeHookDebriefs(new Date("2026-12-07T12:00:00"))).toHaveLength(0);
    expect(await db().syncQueue.count()).toBe(2);
  });
});
