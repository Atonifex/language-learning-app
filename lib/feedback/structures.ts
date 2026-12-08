/**
 * "Which curriculum structures does this sentence use?" — one detector shared by the
 * server (Feedback Engine, Upgrade Reports, evals) and the browser (fix tracking on
 * story turns, live scenes, Free Talk and cards; "structures you use on your own").
 *
 * It only needs each pattern's id and its surface string ("既然…就…"), so the browser
 * runs it over the small PATTERN_LABELS map instead of shipping the ~150 KB
 * patterns.json. pattern-labels.test.ts keeps the two in step.
 *
 * Pure and dependency-free so it is cheap to unit-test and safe in both runtimes.
 */
import { PATTERN_LABELS } from "./pattern-labels";

export type PatternSurface = { id: string; pattern: string };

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

function buildMatcher(p: PatternSurface): Matcher | null {
  if (SKIP_DETECT.has(p.id)) return null;
  const special = SPECIAL[p.id];
  if (special) return { id: p.id, test: (t) => special.test(t) };
  // "占…的百分之… / 比…增长了百分之…" lists two whole frames: either one counts.
  const frames = p.pattern.split(/\s+\/\s+/).filter(Boolean);
  if (frames.length > 1) {
    const subs = frames.map((f) => buildMatcher({ id: p.id, pattern: f })).filter((m): m is Matcher => m !== null);
    return subs.length ? { id: p.id, test: (t) => subs.some((m) => m.test(t)) } : null;
  }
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

/**
 * Build a detector over a pattern list. Returns ids in the list's order, deduped, so
 * results are stable (curriculum order) whatever order the sentences come in.
 */
export function makeStructureDetector(patterns: readonly PatternSurface[]): (text: string | readonly string[]) => string[] {
  const matchers = patterns.map(buildMatcher).filter((m): m is Matcher => m !== null);
  const order = patterns.map((p) => p.id);
  return (text) => {
    const texts = typeof text === "string" ? [text] : text;
    const found = new Set<string>();
    for (const t of texts) for (const m of matchers) if (m.test(t)) found.add(m.id);
    return order.filter((id) => found.has(id));
  };
}

let browserDetector: ((text: string | readonly string[]) => string[]) | null = null;

/** Browser-side detection over the label map (same matcher rules as the server). */
export function detectStructures(text: string | readonly string[]): string[] {
  browserDetector ??= makeStructureDetector(Object.entries(PATTERN_LABELS).map(([id, pattern]) => ({ id, pattern })));
  return browserDetector(text);
}
