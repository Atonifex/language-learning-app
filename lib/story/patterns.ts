/**
 * Detects whether a target structure (from content/zh/curriculum/patterns.json) is
 * present in a piece of Chinese text. Used by the story validator ("target structures
 * present"), the Upgrade It / Debate games and the scene judge.
 *
 * Pattern strings look like "既然…就…", "不仅…而且/还…", "并不/并没(有)" or
 * "V+起来(想起来)". We turn each into ordered parts with alternatives: every part must
 * appear, in order, somewhere in the text. A few patterns can't be written that way
 * (potential complements), so they get a hand-written regex.
 */

export type PatternLike = { id: string; pattern: string };

/** Regex overrides for patterns whose surface form is a slot, not fixed words. */
const OVERRIDES: Record<string, RegExp> = {
  // V得/不 + result complement: 说不清楚, 听得懂, 来不及 …
  debu: /\p{Script=Han}(得|不)(了|清楚|动|完|到|见|懂|起|下|出|来|去|开|住|着|好)/u,
  shide: /是.{1,20}的/u,
  beirangjiao: /(被|让|叫).{1,8}(了|走|偷|骂|发现|拿)/u,
};

/** Ordered parts, each a list of alternatives. "既然…就…" → [["既然"], ["就"]]. */
export function patternParts(pattern: string): string[][] {
  const cleaned = pattern
    .replace(/[(（][^)）]*[)）]/g, "") // drop examples / optional bits: (有), (想起来)
    .replace(/[A-Za-z+]+/g, " ") // drop slot markers: V, +complement, passive
    .replace(/[，,。]/g, "");
  return cleaned
    .split(/…+|\.\.\.|\s+/)
    .map((part) => part.split("/").map((a) => a.trim()).filter(Boolean))
    .filter((alts) => alts.length > 0);
}

/**
 * A few patterns list two whole frames: "占…的百分之… / 比…增长了百分之…" means either
 * frame, not both in a row. Split on a slash with spaces around it (an alternative
 * inside a frame, 而且/还, has no spaces) and accept any frame.
 */
export function patternFrames(pattern: string): string[] {
  return pattern.split(/\s+\/\s+/).map((f) => f.trim()).filter(Boolean);
}

export function hasPattern(text: string, p: PatternLike): boolean {
  const override = OVERRIDES[p.id];
  if (override) return override.test(text);
  const frames = patternFrames(p.pattern);
  if (frames.length > 1) return frames.some((f) => hasPattern(text, { id: `${p.id}#frame`, pattern: f }));
  const parts = patternParts(p.pattern);
  if (parts.length === 0) return false;
  let from = 0;
  for (const alts of parts) {
    let best = -1;
    let len = 0;
    for (const a of alts) {
      const i = text.indexOf(a, from);
      if (i >= 0 && (best < 0 || i < best)) { best = i; len = a.length; }
    }
    if (best < 0) return false;
    from = best + len;
  }
  return true;
}

/** Pattern ids (from `ids`) found in the text. Unknown ids are ignored. */
export function patternsIn(text: string, ids: readonly string[], all: ReadonlyMap<string, PatternLike>): string[] {
  return ids.filter((id) => {
    const p = all.get(id);
    return p ? hasPattern(text, p) : false;
  });
}
