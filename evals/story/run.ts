/**
 * Story generation eval: `npm run eval:story` (or `npx tsx evals/story/run.ts`).
 *
 * Generates 10 `generated` beats spread across 3 complete stories through the real
 * pipeline (server/story/generate.ts: Claude writer → validator → up to 2 rewrites →
 * fallback), with live Claude when ANTHROPIC_API_KEY is set and the deterministic mock
 * otherwise. Reports the numbers the spec cares about:
 *  - first-try pass rate (validator happy on attempt 1; spec target ≥ 90%),
 *  - final pass rate (no fallback needed),
 *  - known-word share (target 85-95 %: comprehensible but not trivial),
 *  - which validator rules fail most,
 * and writes evals/story/report.md.
 *
 * Like evals/feedback, it re-execs itself with `--conditions=react-server` so the
 * server modules (which import "server-only") run exactly as in the route.
 * Flags: --mock forces the mock writer; --n=10 sets the number of beats.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const hasCondition = process.execArgv.some((a) => a.includes("react-server")) || process.env.PRIMER_EVAL_CHILD === "1";

if (!hasCondition) {
  const r = spawnSync(process.execPath, [...process.execArgv, "--conditions=react-server", process.argv[1]!, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, PRIMER_EVAL_CHILD: "1" },
  });
  process.exit(r.status ?? 1);
} else {
  void main().catch((e) => { console.error(e); process.exit(1); });
}

/** Spec target (BUILD_SPEC testing section): ≥ 90% of generated passages pass the validator on the first try. */
const FIRST_TRY_TARGET = 90;

type Row = { synthetic: boolean; story: string; chapter: number; beatId: string; attempts: number; fallback: boolean; knownShare?: number; chars: number; issues: string[]; firstLine: string };

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--mock")) process.env.PRIMER_FORCE_MOCKS = "1";
  const n = Number(args.find((a) => a.startsWith("--n="))?.split("=")[1] ?? 10);

  const { zhSlugs, getPlayable } = await import("@/server/story/content");
  const { generateBeat } = await import("@/server/story/generate");
  const { textProviderIsLive } = await import("@/server/ai/text");
  const mode = textProviderIsLive() ? "live" : "mock";

  // Three complete stories with generated beats; take beats round-robin so all three are covered.
  const pools: { slug: string; title: string; items: { chapterId: string; chapter: number; beatId: string }[] }[] = [];
  for (const slug of await zhSlugs()) {
    const s = await getPlayable(slug);
    if (s.status !== "complete") continue;
    const items = s.chapters.flatMap((c) => c.beats.filter((b) => b.type === "generated").map((b) => ({ chapterId: c.id, chapter: c.number, beatId: b.id })));
    if (items.length) pools.push({ slug, title: s.title.en, items });
    if (pools.length === 3) break;
  }
  const jobs: { slug: string; chapterId: string; chapter: number; beatId: string; synthetic?: boolean }[] = [];
  for (let k = 0; jobs.length < n && pools.some((p) => p.items[k]); k++) for (const p of pools) if (p.items[k] && jobs.length < n) jobs.push({ slug: p.slug, ...p.items[k]! });
  // The bibles author only a few generated beats. Top up to n with realistic synthetic
  // briefs: a generated beat appended to a real chapter, briefed from its summary, with
  // the chapter's speakers and first target pattern (exactly what an author would write).
  const synthetic = new Map<string, Awaited<ReturnType<typeof getPlayable>>>();
  for (let k = 0; jobs.length < n && k < 12; k++) {
    for (const p of pools) {
      if (jobs.length >= n) break;
      const base = synthetic.get(p.slug) ?? structuredClone(await getPlayable(p.slug));
      synthetic.set(p.slug, base);
      const ch = base.chapters.filter((c) => c.beats.length > 0)[k * 2 + 1];
      if (!ch) continue;
      const speakers = [...new Set(ch.beats.flatMap((b) => (b.type === "dialogue" ? b.lines.map((l) => l.speaker) : [])).filter((sp) => base.cast.some((c) => c.id === sp)))].slice(0, 2);
      const beatId = `eval_gen_${ch.id}`;
      ch.beats.push({ id: beatId, type: "generated", brief: ch.summary, characters: speakers, targetPatterns: ch.targets.patterns.slice(0, 1), maxChars: 220 });
      jobs.push({ slug: p.slug, chapterId: ch.id, chapter: ch.number, beatId, synthetic: true });
    }
  }
  console.log(`Story eval: ${jobs.length} generated beats across ${pools.length} stories (${pools.map((p) => p.slug).join(", ")}), mode=${mode}`);

  const learner = { estLevel: "B1" as const, hskBand: 4, weakPoints: [], structuresUsed: [] };
  const rows: Row[] = [];
  for (const j of jobs) {
    const story = j.synthetic ? synthetic.get(j.slug)! : await getPlayable(j.slug);
    const started = Date.now();
    const out = await generateBeat({ story, chapterId: j.chapterId, beatId: j.beatId, learner, partnerName: "小雨" });
    const chars = out.lines.reduce((t, l) => t + [...l.zh].filter((c) => /\p{Script=Han}/u.test(c)).length, 0);
    rows.push({ synthetic: !!j.synthetic, story: j.slug, chapter: j.chapter, beatId: j.beatId, attempts: out.attempts, fallback: out.fallback, knownShare: out.knownShare, chars, issues: out.issues.map((i) => i.code), firstLine: out.lines[0]?.zh ?? "" });
    console.log(`  ${j.slug} ch${j.chapter} ${j.beatId}: attempts=${out.attempts} fallback=${out.fallback} known=${out.knownShare !== undefined ? Math.round(out.knownShare * 100) + "%" : "–"} (${Date.now() - started} ms)`);
  }

  const first = rows.filter((r) => r.attempts === 1 && !r.fallback).length;
  const final = rows.filter((r) => !r.fallback).length;
  const shares = rows.map((r) => r.knownShare).filter((x): x is number => typeof x === "number");
  const meanShare = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 0;
  const inBand = shares.filter((s) => s >= 0.85 && s <= 0.95).length;
  const issueCount = new Map<string, number>();
  for (const r of rows) for (const i of r.issues) issueCount.set(i, (issueCount.get(i) ?? 0) + 1);
  const pct = (x: number, d: number) => (d ? `${Math.round((x / d) * 100)}%` : "–");

  const md = [
    "# Story generation eval",
    "",
    `Run: ${new Date().toISOString()} · mode: **${mode}** · ${rows.length} generated beats across ${pools.length} stories.`,
    mode === "mock" ? "\n> Mock mode: the writer is the deterministic offline mock, so these numbers test the pipeline (validator, retries, fallback), not Claude's prose. Set ANTHROPIC_API_KEY and re-run for the real numbers.\n" : "",
    "| Metric | Value | Target |",
    "| --- | --- | --- |",
    `| First-try pass rate | ${pct(first, rows.length)} (${first}/${rows.length}) | ≥ ${FIRST_TRY_TARGET}% |`,
    `| Final pass rate (no fallback) | ${pct(final, rows.length)} (${final}/${rows.length}) | ≥ 95% |`,
    `| Mean known-word share | ${Math.round(meanShare * 100)}% | 85–95% |`,
    `| Beats inside the 85–95% band | ${pct(inBand, shares.length)} | most |`,
    "",
    "## Validator issues (all attempts' final state)",
    "",
    issueCount.size ? [...issueCount.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `- \`${k}\`: ${v}`).join("\n") : "- none",
    "",
    "## Beats",
    "",
    "Beats marked * are synthetic briefs (a chapter summary as the brief) added because the bibles author only a few generated beats.",
    "",
    "| Story | Ch | Beat | Attempts | Fallback | Known | Han chars | First line |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.story} | ${r.chapter} | ${r.beatId}${r.synthetic ? "*" : ""} | ${r.attempts} | ${r.fallback ? "yes" : "no"} | ${r.knownShare !== undefined ? Math.round(r.knownShare * 100) + "%" : "–"} | ${r.chars} | ${r.firstLine.replace(/\|/g, "／").slice(0, 40)} |`),
    "",
  ].join("\n");
  const out = path.join(import.meta.dirname, "report.md");
  fs.writeFileSync(out, md);
  const met = rows.length > 0 && (first / rows.length) * 100 >= FIRST_TRY_TARGET;
  console.log(`\nFirst-try ${pct(first, rows.length)} (target ≥ ${FIRST_TRY_TARGET}%: ${met ? "met" : "MISSED"}), final ${pct(final, rows.length)}, mean known ${Math.round(meanShare * 100)}%. Wrote ${path.relative(process.cwd(), out)}`);
}
