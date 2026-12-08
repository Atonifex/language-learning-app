/**
 * Validator for every generated story passage (spec 6.4 "hybrid authoring"):
 *  1. comprehensibility: 85-95% known words (knownRatio over the learner's known set),
 *  2. target structures present (pattern matcher, lib/story/patterns.ts), and any
 *     target words (leech words placed in the story) present,
 *  3. length within the beat's cap (and not trivially short),
 *  4. persona consistency: every speaker is a real cast member, narrator or "you",
 *     and "you" lines stay in a natural male register,
 *  5. content rules: romance fades to black, nothing explicit.
 *
 * Errors make the generator retry (max 2 regenerations); warnings are reported but
 * accepted. "Too easy" (>95% known) is only a warning on purpose: a passage made of
 * words Ivan knows still teaches through its target structures, and regenerating it
 * to be harder would spend money to make reading less comfortable.
 */
import "server-only";
import type { DialogueLine } from "@/lib/schemas";
import { hasHan, knownRatio } from "@/lib/zh/text";
import { hasPattern, type PatternLike } from "@/lib/story/patterns";

export type Issue = { code: string; severity: "error" | "warning"; message: string };

export type ValidationInput = {
  lines: readonly Pick<DialogueLine, "speaker" | "zh" | "en">[];
  lang?: "zh" | "es";
  known: ReadonlySet<string>;
  /** Words the passage may use without penalty: cast names, the chapter's taught vocab. */
  extraKnown?: readonly string[];
  targetPatterns: readonly string[];
  /** Words that must appear (leech words placed in the story). */
  targetWords?: readonly string[];
  patterns: ReadonlyMap<string, PatternLike>;
  maxChars: number;
  castIds: readonly string[];
  /** Characters the brief says are present; at least one should speak or be named. */
  expectedCharacters?: readonly string[];
  castNames?: Readonly<Record<string, string>>;
  knownMin?: number;
  knownMax?: number;
};

export type ValidationResult = { ok: boolean; issues: Issue[]; knownShare: number; chars: number; patternsFound: string[] };

/**
 * Explicit sexual content is out (spec romance rules); kissing and implied intimacy
 * are fine. Kept deliberately narrow so ordinary words (床 bed, 亲 relatives) pass.
 */
const EXPLICIT_ZH = ["做爱", "性交", "口交", "裸体", "脱光", "床戏", "高潮迭起地", "阴茎", "阴道", "乳房", "色情", "一夜情"];
const EXPLICIT_EN = /\b(sex|sexual intercourse|naked|nude|orgasm|penis|vagina|breasts|porn)\b/i;
/** Cutesy forms the spec says Ivan's own lines must avoid (male register goal). */
const CUTESY = [/人家(?!的|说|都|是)/, /啦~|呀~|嘛~|~+$/, /哒/, /(吃饭饭|睡觉觉|喝水水)/];

const ALWAYS_OK_SPEAKERS = new Set(["narrator", "you"]);

function hanCount(s: string): number {
  return [...s].filter((c) => /\p{Script=Han}/u.test(c)).length;
}

export function validatePassage(input: ValidationInput): ValidationResult {
  const issues: Issue[] = [];
  const lang = input.lang ?? "zh";
  const text = input.lines.map((l) => l.zh).join("\n");
  const chars = lang === "zh" ? hanCount(text) : text.length;

  // 1. Comprehensibility (Chinese only; the Spanish legacy stories are not generated).
  let knownShare = 1;
  if (lang === "zh") {
    const known = new Set(input.known);
    for (const w of input.extraKnown ?? []) known.add(w);
    for (const n of Object.values(input.castNames ?? {})) known.add(n);
    knownShare = knownRatio(text, known);
    const min = input.knownMin ?? 0.85;
    const max = input.knownMax ?? 0.95;
    if (knownShare < min) issues.push({ code: "too_hard", severity: "error", message: `Only ${(knownShare * 100).toFixed(0)}% known words (need ≥ ${min * 100}%). Use simpler, more common words.` });
    else if (knownShare > max) issues.push({ code: "too_easy", severity: "warning", message: `${(knownShare * 100).toFixed(0)}% known words (target ≤ ${max * 100}%).` });
  }

  // 2. Target structures.
  const patternsFound: string[] = [];
  for (const id of input.targetPatterns) {
    const p = input.patterns.get(id);
    if (!p) continue; // ids not in patterns.json (e.g. story-specific slugs) can't be checked
    if (hasPattern(text, p)) patternsFound.push(id);
    else issues.push({ code: "missing_pattern", severity: "error", message: `Target structure ${p.pattern} (${id}) is missing. Use it once, naturally.` });
  }

  // 2b. Target words (leeches flagged for a story placement).
  for (const w of input.targetWords ?? []) {
    if (w && !text.includes(w)) issues.push({ code: "missing_word", severity: "error", message: `The word ${w} is missing. Work it in once, naturally.` });
  }

  // 3. Length.
  const cap = Math.round(input.maxChars * 1.15); // small slack: the cap is a pacing guide, not a hard limit
  if (chars > cap) issues.push({ code: "too_long", severity: "error", message: `${chars} characters; the cap is ${input.maxChars}. Cut it down.` });
  if (chars < Math.min(20, input.maxChars / 4)) issues.push({ code: "too_short", severity: "error", message: `Only ${chars} characters.` });

  // 4. Persona consistency.
  const cast = new Set(input.castIds);
  for (const l of input.lines) {
    if (!ALWAYS_OK_SPEAKERS.has(l.speaker) && !cast.has(l.speaker)) issues.push({ code: "unknown_speaker", severity: "error", message: `Speaker "${l.speaker}" is not in the cast. Use only: ${[...cast].join(", ")}, narrator, you.` });
    if (lang === "zh" && !hasHan(l.zh)) issues.push({ code: "not_chinese", severity: "error", message: `Line "${l.zh.slice(0, 30)}" has no Chinese.` });
    if (!l.en?.trim()) issues.push({ code: "missing_en", severity: "error", message: "Every line needs an English translation." });
    if (l.speaker === "you" && CUTESY.some((re) => re.test(l.zh))) issues.push({ code: "register", severity: "error", message: `Ivan's line "${l.zh}" sounds cutesy; keep his lines in a natural male register.` });
  }
  const expected = input.expectedCharacters ?? [];
  if (expected.length > 0) {
    const present = expected.some((id) => input.lines.some((l) => l.speaker === id) || (input.castNames?.[id] && text.includes(input.castNames[id]!)));
    if (!present) issues.push({ code: "absent_character", severity: "warning", message: `None of ${expected.join(", ")} appears.` });
  }

  // 5. Content rules.
  const en = input.lines.map((l) => l.en ?? "").join(" ");
  if (EXPLICIT_ZH.some((w) => text.includes(w)) || EXPLICIT_EN.test(en)) {
    issues.push({ code: "explicit", severity: "error", message: "Explicit content. Romance fades to black: keep it to tension, flirting, a kiss." });
  }

  return { ok: !issues.some((i) => i.severity === "error"), issues, knownShare, chars, patternsFound };
}
