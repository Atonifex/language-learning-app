/**
 * Validates every content file against its zod schema and checks cross-references:
 * story bibles must reference pattern ids that exist in patterns.json, speakers must
 * be cast members, branch points must point at real chapters, romance characters must
 * be adults, and full stories must have 12-18 chapters.
 *
 * Usage: npm run content:validate [-- --only stories|curriculum] [-- --slug <slug>]
 * Exit code 1 on any error, so CI and subagents can rely on it.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AccentDrill, CanDo, ContentPack, FastSpeechItem, Pattern, StoryBible } from "../lib/schemas";

const root = path.resolve(import.meta.dirname, "..", "content", "zh");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
const slugFilter = args.includes("--slug") ? args[args.indexOf("--slug") + 1] : undefined;
const errors: string[] = [];
const warnings: string[] = [];

function readJson(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { errors.push(`${file}: invalid JSON (${(e as Error).message})`); return undefined; }
}
function check<S extends z.ZodType>(schema: S, data: unknown, label: string): z.output<S> | undefined {
  const r = schema.safeParse(data);
  if (!r.success) { r.error.issues.slice(0, 15).forEach((i) => errors.push(`${label}: ${i.path.join(".")}: ${i.message}`)); return undefined; }
  return r.data;
}

const patternIds = new Set<string>();
const curDir = path.join(root, "curriculum");
if (only !== "stories") {
  const pf = path.join(curDir, "patterns.json");
  if (fs.existsSync(pf)) {
    const pats = check(z.array(Pattern), readJson(pf), "patterns.json") ?? [];
    for (const p of pats) { if (patternIds.has(p.id)) errors.push(`patterns.json: duplicate id ${p.id}`); patternIds.add(p.id); }
    console.log(`patterns: ${pats.length}`);
  } else warnings.push("patterns.json missing");
  const packDir = path.join(curDir, "packs");
  if (fs.existsSync(packDir)) {
    for (const f of fs.readdirSync(packDir).filter((f) => f.endsWith(".json"))) {
      const pack = check(ContentPack, readJson(path.join(packDir, f)), `packs/${f}`);
      if (pack) console.log(`pack ${pack.id}: ${pack.items.length} items`);
    }
  }
  for (const [file, schema] of [["can-do.json", z.array(CanDo)], ["fast-speech.json", z.array(FastSpeechItem)], ["accent-drills.json", z.array(AccentDrill)]] as const) {
    const f = path.join(curDir, file);
    if (fs.existsSync(f)) { const d = check(schema as z.ZodType<unknown[]>, readJson(f), file); if (d) console.log(`${file}: ${d.length}`); }
    else warnings.push(`${file} missing`);
  }
} else {
  const pf = path.join(curDir, "patterns.json");
  if (fs.existsSync(pf)) (JSON.parse(fs.readFileSync(pf, "utf8")) as { id: string }[]).forEach((p) => patternIds.add(p.id));
}
// Seed ids are valid targets even before patterns.json is complete.
const seed = path.join(curDir, "pattern-ids.seed.tsv");
const seedIds = fs.existsSync(seed) ? fs.readFileSync(seed, "utf8").split("\n").map((l) => l.split("\t")[0]!).filter(Boolean) : [];
const knownPatternIds = new Set([...patternIds, ...seedIds]);

if (only !== "curriculum") {
  const storyDir = path.join(root, "stories");
  for (const slug of fs.existsSync(storyDir) ? fs.readdirSync(storyDir) : []) {
    if (slugFilter && slug !== slugFilter) continue;
    const f = path.join(storyDir, slug, "bible.json");
    if (!fs.existsSync(f)) continue;
    const b = check(StoryBible, readJson(f), `${slug}/bible.json`);
    if (!b) continue;
    const label = `${slug}`;
    if (b.meta.slug !== slug) errors.push(`${label}: meta.slug "${b.meta.slug}" must equal folder name`);
    const castIds = new Set(b.cast.map((c) => c.id));
    const chapters = b.acts.flatMap((a) => a.chapters);
    const chapterIds = new Set(chapters.map((c) => c.id));
    const taleIds = new Set(b.primerTales.map((t) => t.id));
    if (b.meta.status === "complete" && (chapters.length < 12 || chapters.length > 18)) errors.push(`${label}: complete story needs 12-18 chapters, has ${chapters.length}`);
    if (b.meta.status === "skeleton" && (chapters.length < 12 || chapters.length > 18)) warnings.push(`${label}: skeleton has ${chapters.length} chapters (target 12-18)`);
    if (b.branchPoints.length < 2) errors.push(`${label}: needs 2-3 branch points`);
    b.acts.forEach((a, i) => { if (a.number !== i + 1) errors.push(`${label}: act ${i} numbered ${a.number}`); });
    for (const c of b.cast) if (c.isRomanceable && c.age < 21) errors.push(`${label}: romance character ${c.id} must be an adult (21+), is ${c.age}`);
    for (const bp of b.branchPoints) if (!chapterIds.has(bp.chapterId)) errors.push(`${label}: branch ${bp.id} → unknown chapter ${bp.chapterId}`);
    for (const p of b.curriculum.patterns) if (!knownPatternIds.has(p)) warnings.push(`${label}: curriculum pattern "${p}" not in patterns.json/seed`);
    const ids = new Set<string>();
    for (const ch of chapters) {
      if (b.meta.status === "complete" && ch.beats.length < 4) errors.push(`${label}/${ch.id}: complete story chapters need >= 4 beats (has ${ch.beats.length})`);
      for (const p of ch.targets.patterns) if (!knownPatternIds.has(p)) warnings.push(`${label}/${ch.id}: target pattern "${p}" unknown`);
      if (b.meta.status === "complete") {
        const types = new Set(ch.beats.map((x) => x.type));
        if (!types.has("speak") && !types.has("live_scene")) errors.push(`${label}/${ch.id}: needs at least one speaking turn (speak or live_scene)`);
        if (!types.has("challenge") && !types.has("choice")) warnings.push(`${label}/${ch.id}: no challenge or choice beat`);
        if (ch.beats.at(-1)?.type !== "cliffhanger") warnings.push(`${label}/${ch.id}: last beat is not a cliffhanger`);
      }
      for (const beat of ch.beats) {
        const bid = `${ch.id}/${beat.id}`;
        if (ids.has(bid)) errors.push(`${label}: duplicate beat id ${bid}`);
        ids.add(bid);
        const speakers = beat.type === "dialogue" ? beat.lines.map((l) => l.speaker) : beat.type === "live_scene" ? [...beat.characters, beat.openingLine.speaker] : [];
        for (const s of speakers) if (!castIds.has(s) && s !== "narrator" && s !== "you") errors.push(`${label}/${bid}: unknown speaker "${s}"`);
        if (beat.type === "primer_tale" && !taleIds.has(beat.taleId)) errors.push(`${label}/${bid}: unknown tale ${beat.taleId}`);
        if (beat.type === "choice") for (const o of beat.options) for (const k of Object.keys(o.effects?.meters ?? {})) if (!castIds.has(k)) errors.push(`${label}/${bid}: meter for unknown character ${k}`);
      }
    }
    const beatsTotal = chapters.reduce((n, c) => n + c.beats.length, 0);
    console.log(`story ${slug} (${b.meta.status}): ${chapters.length} chapters, ${beatsTotal} beats, ${b.cast.length} cast, ${b.primerTales.length} tales`);
  }
}

warnings.slice(0, 60).forEach((w) => console.log(`warn: ${w}`));
if (warnings.length > 60) console.log(`… ${warnings.length - 60} more warnings`);
if (errors.length) { errors.forEach((e) => console.error(`ERROR: ${e}`)); console.error(`\n${errors.length} error(s)`); process.exit(1); }
console.log("content OK");
