// The daily job in mock mode: returns 3 sample items and is idempotent per day.
import { beforeEach, describe, expect, it } from "vitest";
import { NewsItem } from "@/lib/schemas";
import { _resetNewsCache, itemToRow, rowToItem, runDailyNews, storyId } from "./daily";

describe("runDailyNews (mock mode)", () => {
  beforeEach(() => _resetNewsCache());
  it("generates 3 valid items, then reuses them", async () => {
    const first = await runDailyNews({ date: "2026-12-07" });
    expect(first.mode).toBe("mock");
    expect(first.source).toBe("generated");
    expect(first.items).toHaveLength(3);
    first.items.forEach((i) => NewsItem.parse(i));
    const again = await runDailyNews({ date: "2026-12-07" });
    expect(again.source).toBe("cache");
    expect(again.items.map((i) => i.id)).toEqual(first.items.map((i) => i.id));
  });
  it("shares one in-flight run between concurrent calls", async () => {
    const [a, b] = await Promise.all([runDailyNews({ date: "2026-12-09" }), runDailyNews({ date: "2026-12-09" })]);
    expect(a).toBe(b);
  });
  it("round-trips items through the DB row mapping", async () => {
    const { items } = await runDailyNews({ date: "2026-12-10" });
    const row = itemToRow(items[0]!);
    expect(rowToItem(row)).toEqual(items[0]);
  });
  it("makes stable ids per day and url", () => {
    expect(storyId("2026-12-07", "https://a.test/1")).toBe(storyId("2026-12-07", "https://a.test/1"));
    expect(storyId("2026-12-07", "https://a.test/1")).toMatch(/^2026-12-07-[0-9a-f]{12}$/);
  });
});
