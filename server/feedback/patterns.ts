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
// Pattern detection
// ---------------------------------------------------------------------------

/**
 * Complement patterns (V+出来, V得/不+complement…) are too generic to detect by
 * substring without a parser: 出来 appears in half of all sentences. We skip them
 * rather than report structures he did not really choose.
 */
const SKIP_DETECT = new Set(["debu", "chulai", "qilai", "xiaqu", "xialai", "kanqilai"]);

/** Hand-tuned detectors where the generic "segments in order" rule over-matches. */
const SPECIAL: Record<string, RegExp> = {
  // 是…的 only when 的 closes the clause (我是坐高铁来的), not 我是他的朋友.
  shide: /是[^，。！？,.!?的]{1,12}的(?=[，。！？,.!?]|$)/u,
  // Passive: 被 is unambiguous; 让/叫 are mostly "let/call" so we do not count them.
  beirangjiao: /被(?![子窝褥])/u, // 被子 (quilt) is not a passive
  // 以…为… needs a gap; 以为 ("wrongly thought") is a different word.
  yi_wei: /以[^为，。]{1,8}为/u,
  // 把…给… must have something between 把 and 给.
  bagei: /把[^，。]{1,8}给/u,
};

type Matcher = { id: string; test: (t: string) => boolean };

/** Turn "不仅…而且/还…" into ordered segments with alternatives: [["不仅"],["而且","还"]]. */
function segmentsOf(pattern: string): string[][] {
  return pattern
    .replace(/\([^)]*\)|（[^）]*）/g, "") // drop example glosses like (说不清楚)
    .replace(/[A-Za-z+]+/g, "") // drop "V+", "passive"
    .split(/…|，|,/)
    .map((seg) => seg.split("/").map((s) => s.trim()).filter((s) => /\p{Script=Han}/u.test(s)))
    .filter((alts) => alts.length > 0);
}

function buildMatcher(p: PatternInfo): Matcher | null {
  if (SKIP_DETECT.has(p.id)) return null;
  const special = SPECIAL[p.id];
  if (special) return { id: p.id, test: (t) => special.test(t) };
  const segs = segmentsOf(p.pattern);
  if (segs.length === 0) return null;
  return {
    id: p.id,
    test: (t) => {
      let from = 0;
      for (let i = 0; i < segs.length; i++) {
        let best = -1;
        let bestLen = 0;
        for (const alt of segs[i]!) {
          const at = t.indexOf(alt, from);
          if (at >= 0 && (best < 0 || at < best)) { best = at; bestLen = alt.length; }
        }
        if (best < 0) return false;
        // Multi-part frames need material between the parts (既然…就…, not 既然就).
        if (i > 0 && best === from && segs.length > 1) return false;
        from = best + bestLen;
      }
      return true;
    },
  };
}

const MATCHERS = PATTERNS.map(buildMatcher).filter((m): m is Matcher => m !== null);

/** Pattern ids a sentence (or several) uses, in curriculum order, deduped. */
export function structuresUsed(text: string | string[]): string[] {
  const texts = Array.isArray(text) ? text : [text];
  const found = new Set<string>();
  for (const t of texts) for (const m of MATCHERS) if (m.test(t)) found.add(m.id);
  // 无论/不管 frames contain 都; 连…都 would also fire on 不管…都 sentences only if 连 is present, fine.
  return PATTERNS.map((p) => p.id).filter((id) => found.has(id));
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
