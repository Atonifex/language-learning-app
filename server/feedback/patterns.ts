/**
 * Curriculum knowledge the Feedback Engine needs:
 *  - the ~80 target patterns (ids are used as `pattern_id` in FeedbackItems),
 *  - the male-register pack (what to add / reduce / keep, spec 6.8),
 *  - a cheap detector for which patterns a sentence uses ("structures used
 *    unprompted" in the Upgrade and Weekly reports),
 *  - the compact, static text block that goes into the prompt-cached part of every
 *    feedback request (same bytes every call, so the cache actually hits).
 *
 * Kept free of "server-only" so the eval runner and unit tests can import it directly.
 */
import patternsJson from "@/content/zh/curriculum/patterns.json";
import registerPackJson from "@/content/zh/curriculum/packs/male-register.json";
import { makeStructureDetector } from "@/lib/feedback/structures";

export type PatternInfo = { id: string; pattern: string; meaning_en: string; examples: { zh: string; en: string }[]; drillTemplate?: string };
type PackItemInfo = { id: string; zh: string; en: string; tags?: string[] };

export const PATTERNS: PatternInfo[] = (patternsJson as unknown as PatternInfo[]).map((p) => ({
  id: p.id,
  pattern: p.pattern,
  meaning_en: p.meaning_en,
  examples: p.examples,
  drillTemplate: p.drillTemplate,
}));

const byId = new Map(PATTERNS.map((p) => [p.id, p]));
export function getPattern(id: string): PatternInfo | undefined {
  return byId.get(id);
}
export function isPatternId(id: string): boolean {
  return byId.has(id);
}

const REGISTER_ITEMS = (registerPackJson as unknown as { items: PackItemInfo[] }).items;
const tagged = (tag: string) => REGISTER_ITEMS.filter((i) => i.tags?.includes(tag)).map((i) => i.zh);

/** Male-typical fillers, particles and banter (spec 6.8 "Add"). */
export const REGISTER_ADD = tagged("add");
/** Cutesy / feminine-coded forms (spec 6.8 "Reduce"): register notes, never errors. */
export const REGISTER_REDUCE = tagged("reduce");
/** Particles everyone uses (spec 6.8 "Keep"): never flag these. */
export const REGISTER_KEEP_PARTICLES = ["吧", "啊", "呢", "嘛"];

// ---------------------------------------------------------------------------
// Pattern detection (the matcher rules live in lib/feedback/structures.ts so the
// browser's fix tracking uses exactly the same detector)
// ---------------------------------------------------------------------------

const detect = makeStructureDetector(PATTERNS);

/** Pattern ids a sentence (or several) uses, in curriculum order, deduped. */
export function structuresUsed(text: string | string[]): string[] {
  return detect(text);
}

/** Male-register "add" items present in the text (for specific praise). */
export function registerAddsUsed(text: string): string[] {
  const out: string[] = [];
  for (const zh of REGISTER_ADD) {
    for (const form of zh.split(/[\/／。、]/).map((s) => s.replace(/[！!，,…~～\s]/g, "").trim()).filter(Boolean)) {
      // Single characters like 行 / 牛 / 靠 are too ambiguous inside words; require them to stand alone.
      if (form.length === 1) {
        if (new RegExp(`(^|[，。！？,.!?\\s])${form}(啊|吧|了|！|!|，|。|$)`, "u").test(text)) out.push(form);
      } else if (text.includes(form)) out.push(form);
    }
  }
  return [...new Set(out)];
}

// ---------------------------------------------------------------------------
// Cacheable prompt context
// ---------------------------------------------------------------------------

let cached: string | null = null;

/**
 * The static block for prompt caching: pattern list + register guidance. Built once
 * per process and byte-identical across calls (no timestamps, stable ordering), which
 * is what makes `cache_control` actually hit.
 */
export function feedbackCacheableContext(): string {
  if (cached) return cached;
  const patternLines = PATTERNS.map((p) => `${p.id} | ${p.pattern} | ${p.meaning_en.slice(0, 90)}`).join("\n");
  cached = [
    "## Target patterns (use these ids as pattern_id; the advanced version should use one of these)",
    patternLines,
    "",
    "## Male register (spec 6.8)",
    `Add (model these for him): ${REGISTER_ADD.join("、")}`,
    `Reduce (register notes only, never errors): ${REGISTER_REDUCE.join("、")}`,
    `Keep (everyone uses them, never flag): ${REGISTER_KEEP_PARTICLES.join("、")}`,
    "Context: 您 and 叔叔/阿姨 with elders, banter with friends, formal with business contacts.",
  ].join("\n");
  return cached;
}
