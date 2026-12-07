/**
 * Guards the client-side label map against drifting from content/zh/curriculum/patterns.json.
 * A wrong label fails; a pattern added to the curriculum but not yet to the map only
 * warns (the UI falls back to the id), so content work never breaks CI.
 */
import { describe, expect, it } from "vitest";
import patterns from "@/content/zh/curriculum/patterns.json";
import { PATTERN_LABELS, patternLabel } from "./pattern-labels";

describe("pattern labels", () => {
  const fromJson = Object.fromEntries((patterns as { id: string; pattern: string }[]).map((p) => [p.id, p.pattern]));

  it("agrees with patterns.json for every id it knows", () => {
    for (const [id, label] of Object.entries(PATTERN_LABELS)) {
      if (id in fromJson) expect(label, id).toBe(fromJson[id]);
    }
    const missing = Object.keys(fromJson).filter((id) => !(id in PATTERN_LABELS));
    if (missing.length) console.warn(`pattern-labels.ts is missing ${missing.length} id(s): ${missing.join(", ")}`);
  });

  it("falls back to the id", () => {
    expect(patternLabel("jiranjiu")).toBe("既然…就…");
    expect(patternLabel("unknown_id")).toBe("unknown_id");
  });
});
