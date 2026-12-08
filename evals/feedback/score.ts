/**
 * Scoring for the Feedback Engine eval (spec 6.6 "Feedback evals"). Shared by the CLI
 * runner (evals/feedback/run.ts, live or mock) and the Vitest suite (mock), so CI and
 * the live eval measure exactly the same thing.
 *
 * Definitions:
 *  - "flagged" = the turn would show an amber/red chip (any severity 1-2 item or a
 *    register note). Green turns with only upgrades or suggestions are NOT flagged:
 *    an upgrade on a correct sentence isn't calling it wrong.
 *  - clean-set precision = share of must-not-flag sentences left unflagged (target 0.9).
 *  - recall = share of seeded utterances where an item of an expected category came
 *    back (any severity; complexity upgrades are severity 3 by design) (target 0.8).
 *  - key match = the caught item's error-log key equals the fixture key (diagnostic only:
 *    the live model chooses its own wording, so keys rarely match exactly).
 */
import fixturesJson from "./fixtures.json";
import type { FeedbackItem, ChipVerdict } from "@/lib/schemas";
import { errorSignature } from "@/lib/feedback/signature";

export type SeededFixture = { id: string; kind: string; text: string; categories: string[]; key: string; note: string; situation?: string };
export type CleanFixture = { id: string; text: string; note: string };
export type Fixtures = { seeded: SeededFixture[]; mustNotFlag: CleanFixture[] };
export type TurnLike = { verdict: ChipVerdict; items: FeedbackItem[] };

export const FIXTURES = fixturesJson as unknown as Fixtures;
export const TARGETS = { precision: 0.9, recall: 0.8 };

export function isFlagged(fb: TurnLike): boolean {
  return fb.verdict !== "green";
}

export type EvalResult = {
  precisionClean: number;
  recall: number;
  standardPrecision: number;
  keyMatch: number;
  perKind: Record<string, { caught: number; total: number }>;
  misses: { id: string; text: string; got: string }[];
  falseFlags: { id: string; text: string; got: string }[];
  n: { seeded: number; clean: number };
};

const describe = (fb: TurnLike) => `${fb.verdict}: ${fb.items.map((i) => `[${i.category}/${i.severity}] ${i.corrected}`).join(" ; ") || "no items"}`;

export function score(fx: Fixtures, results: Map<string, TurnLike>): EvalResult {
  const perKind: EvalResult["perKind"] = {};
  const misses: EvalResult["misses"] = [];
  const falseFlags: EvalResult["falseFlags"] = [];
  let caught = 0;
  let keyHits = 0;
  let seededFlagged = 0;
  for (const s of fx.seeded) {
    const fb = results.get(s.id);
    const k = (perKind[s.kind] ??= { caught: 0, total: 0 });
    k.total++;
    if (!fb) { misses.push({ id: s.id, text: s.text, got: "no result" }); continue; }
    if (isFlagged(fb)) seededFlagged++;
    const hit = fb.items.find((i) => s.categories.includes(i.category));
    if (hit) {
      caught++;
      k.caught++;
      if (errorSignature(hit) === s.key) keyHits++;
    } else misses.push({ id: s.id, text: s.text, got: describe(fb) });
  }
  let clean = 0;
  for (const c of fx.mustNotFlag) {
    const fb = results.get(c.id);
    if (fb && !isFlagged(fb)) clean++;
    else falseFlags.push({ id: c.id, text: c.text, got: fb ? describe(fb) : "no result" });
  }
  const fp = fx.mustNotFlag.length - clean;
  return {
    precisionClean: clean / Math.max(1, fx.mustNotFlag.length),
    recall: caught / Math.max(1, fx.seeded.length),
    standardPrecision: seededFlagged / Math.max(1, seededFlagged + fp),
    keyMatch: keyHits / Math.max(1, caught),
    perKind,
    misses,
    falseFlags,
    n: { seeded: fx.seeded.length, clean: fx.mustNotFlag.length },
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function renderReport(r: EvalResult, meta: { mode: "live" | "mock"; model?: string; ms: number; date: string }): string {
  const pass = (v: number, t: number) => (v >= t ? "PASS" : "FAIL");
  const lines = [
    "# Feedback Engine eval",
    "",
    `Run ${meta.date} · mode **${meta.mode}**${meta.model ? ` (${meta.model})` : ""} · ${r.n.seeded} seeded errors, ${r.n.clean} must-not-flag sentences · ${(meta.ms / 1000).toFixed(1)} s`,
    "",
    "| Metric | Value | Target | Result |",
    "| --- | --- | --- | --- |",
    `| Precision on the must-not-flag set (share left green) | ${pct(r.precisionClean)} | ${pct(TARGETS.precision)} | ${pass(r.precisionClean, TARGETS.precision)} |`,
    `| Recall on seeded errors (expected category returned) | ${pct(r.recall)} | ${pct(TARGETS.recall)} | ${pass(r.recall, TARGETS.recall)} |`,
    `| Standard precision (flagged seeded / all flagged) | ${pct(r.standardPrecision)} | n/a | info |`,
    `| Error-log key match among caught | ${pct(r.keyMatch)} | n/a | info |`,
    "",
    "## Recall by kind",
    "",
    "| Kind | Caught | Total |",
    "| --- | --- | --- |",
    ...Object.entries(r.perKind).map(([k, v]) => `| ${k} | ${v.caught} | ${v.total} |`),
    "",
    "## Missed seeded errors",
    "",
    ...(r.misses.length ? r.misses.map((m) => `- **${m.id}** ${m.text} → ${m.got}`) : ["None."]),
    "",
    "## False flags on must-not-flag sentences",
    "",
    ...(r.falseFlags.length ? r.falseFlags.map((m) => `- **${m.id}** ${m.text} → ${m.got}`) : ["None."]),
    "",
  ];
  if (meta.mode === "mock") {
    lines.push(
      "## Note on mock mode",
      "",
      "The mock is the rule-based detector set in server/feedback/heuristics.ts. Its rules were written alongside these fixtures, so mock recall overstates how it does on unseen sentences; the seeded items marked \"mock not expected to catch\" show its real blind spots (duration placement, double objects, unusual tone slips). Run with ANTHROPIC_API_KEY set for the number that matters.",
      "",
    );
  }
  return lines.join("\n");
}
