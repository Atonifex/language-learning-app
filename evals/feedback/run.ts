/**
 * Feedback Engine eval runner: `npm run eval:feedback` (or `npx tsx evals/feedback/run.ts`).
 *
 * Runs every fixture in evals/feedback/fixtures.json through the real engine's turn
 * layer (live Claude when ANTHROPIC_API_KEY is set, the rule-based mock otherwise),
 * prints precision on the must-not-flag set and recall on seeded errors against the
 * spec targets (0.9 / 0.8), and writes evals/feedback/report.md.
 *
 * Why the re-exec: server modules import "server-only", which throws unless Node
 * resolves with the "react-server" condition (as Next does for route handlers). Rather
 * than stub it, we restart this script once with `--conditions=react-server`, so the
 * eval exercises exactly the code the routes run.
 *
 * Flags: --mock forces the mock even when a key is present; --concurrency=N (live).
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
  void main();
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--mock")) process.env.PRIMER_FORCE_MOCKS = "1";
  const concurrency = Number(args.find((a) => a.startsWith("--concurrency="))?.split("=")[1] ?? 4);

  // Dynamic imports: only after the condition is in place (see header).
  const { turn } = await import("@/server/feedback/engine");
  const { textProviderIsLive } = await import("@/server/ai/text");
  const { env } = await import("@/server/env");
  const { FIXTURES, TARGETS, renderReport, score } = await import("./score");
  type TurnLike = import("./score").TurnLike;

  const mode = textProviderIsLive() ? "live" : "mock";
  console.log(`Feedback eval: ${FIXTURES.seeded.length} seeded + ${FIXTURES.mustNotFlag.length} must-not-flag, mode=${mode}`);

  const jobs = [
    ...FIXTURES.seeded.map((s) => ({ id: s.id, text: s.text, situation: s.situation })),
    ...FIXTURES.mustNotFlag.map((c) => ({ id: c.id, text: c.text, situation: undefined as string | undefined })),
  ];
  const results = new Map<string, TurnLike>();
  let anyMock = false;
  const started = Date.now();
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++]!;
      try {
        const fb = await turn({ context: "scene", text: job.text, situation: job.situation });
        if (fb.mock) anyMock = true;
        results.set(job.id, fb);
      } catch (err) {
        console.error(`  ${job.id} failed:`, err instanceof Error ? err.message : err);
      }
      process.stdout.write(".");
    }
  }
  await Promise.all(Array.from({ length: mode === "live" ? concurrency : 1 }, worker));
  process.stdout.write("\n");

  const r = score(FIXTURES, results);
  const ms = Date.now() - started;
  const md = renderReport(r, { mode, model: mode === "live" ? env.modelFast : undefined, ms, date: new Date().toISOString().slice(0, 16).replace("T", " ") });
  const out = path.join(import.meta.dirname, "report.md");
  fs.writeFileSync(out, md + (mode === "live" && anyMock ? "\nWarning: some live calls failed and fell back to the mock.\n" : ""));

  const fmt = (x: number) => (x * 100).toFixed(1) + "%";
  console.log(`Precision (must-not-flag left green): ${fmt(r.precisionClean)}  target ${fmt(TARGETS.precision)}`);
  console.log(`Recall (seeded errors caught):        ${fmt(r.recall)}  target ${fmt(TARGETS.recall)}`);
  console.log(`Misses: ${r.misses.map((m) => m.id).join(", ") || "none"}`);
  console.log(`False flags: ${r.falseFlags.map((m) => m.id).join(", ") || "none"}`);
  console.log(`Report written to ${path.relative(process.cwd(), out)}`);
}
