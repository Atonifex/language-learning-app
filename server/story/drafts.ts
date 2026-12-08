/**
 * Drafts for whole generated chapters (Story Remix, Life Hooks).
 *
 * Why a separate, flatter draft schema: the bible's Beat union has free-form game
 * configs (`z.record(z.unknown())`) and deep discriminated unions, which are hard for
 * a model to fill reliably through structured outputs. Claude fills this simple shape
 * instead; `draftToChapter` converts it into real beats and then the result is parsed
 * with the bible's own `Chapter` schema, so a generated chapter is exactly as valid as
 * an authored one. `validateChapter` then runs the passage validator over all of it.
 */
import "server-only";
import { z } from "zod";
import { Chapter, type Beat, type Character } from "@/lib/schemas";
import { segment } from "@/lib/zh/text";
import type { PatternLike } from "@/lib/story/patterns";
import { validatePassage, type Issue } from "./validate";

const Line = z.object({ speaker: z.string(), zh: z.string(), en: z.string() });
const Bi = z.object({ zh: z.string(), en: z.string() });

export const DraftBeat = z.object({
  type: z.enum(["narration", "dialogue", "choice", "speak", "live_scene", "challenge", "cliffhanger"]),
  lines: z.array(Line).optional(), // narration / dialogue / cliffhanger
  prompt: Bi.optional(), // choice / speak
  options: z.array(z.object({ zh: z.string(), en: z.string(), flag: z.string().optional(), meterCharacter: z.string().optional(), meterDelta: z.number().optional(), response: Line.optional() })).optional(),
  modelAnswers: z.array(z.string()).optional(), // speak
  targetPattern: z.string().optional(),
  characters: z.array(z.string()).optional(), // live_scene
  goal: Bi.optional(),
  successCriteria: z.array(z.string()).optional(),
  openingLine: Line.optional(),
  hints: z.array(Bi).optional(),
  game: z.enum(["sentence_forge", "tone_sniper", "upgrade_it", "retell", "say_it_like_a_local"]).optional(), // challenge
  framing: Bi.optional(),
  sentence: z.string().optional(), // sentence_forge answer
  words: z.array(z.string()).optional(), // tone_sniper
  plain: z.string().optional(), // upgrade_it
  model: z.string().optional(),
  localOptions: z.array(z.object({ zh: z.string(), kind: z.enum(["textbook", "natural", "too_slangy"]), why: z.string() })).optional(),
});
export type DraftBeat = z.infer<typeof DraftBeat>;

export const DraftChapter = z.object({
  title: Bi,
  summary: z.string(),
  hook: z.string(),
  cliffhanger: z.string(),
  patterns: z.array(z.string()).max(4),
  vocab: z.array(z.string()).max(10),
  beats: z.array(DraftBeat).min(4).max(12),
});
export type DraftChapter = z.infer<typeof DraftChapter>;

export const DraftCastMember = z.object({ id: z.string(), name: z.string(), nameEn: z.string().optional(), age: z.number().int(), role: z.string(), personality: z.string(), speechStyle: z.string(), gender: z.enum(["male", "female"]) });

/** Split a sentence into 3-6 drag chunks for Sentence Forge (by punctuation, then words). */
export function chunkSentence(sentence: string): string[] {
  const byPunct = sentence.match(/[^，。！？、,]+[，。！？、,]?/g) ?? [sentence];
  if (byPunct.length >= 3) return byPunct.slice(0, 6);
  const ws = segment(sentence).map((s) => s.text);
  const size = Math.max(1, Math.ceil(ws.length / 4));
  const out: string[] = [];
  for (let i = 0; i < ws.length; i += size) out.push(ws.slice(i, i + size).join(""));
  return out;
}

const AZURE: Record<"male" | "female", { young: string; old: string }> = {
  male: { young: "zh-CN-YunxiNeural", old: "zh-CN-YunzeNeural" },
  female: { young: "zh-CN-XiaoxiaoNeural", old: "zh-CN-XiaoruiNeural" },
};

export function draftCastToCharacters(cast: z.infer<typeof DraftCastMember>[]): Character[] {
  return cast.map((c) => ({
    id: c.id.toLowerCase().replace(/[^a-z0-9_]/g, "_") || "char",
    name: c.name, nameEn: c.nameEn, age: Math.max(18, Math.min(100, c.age)), role: c.role, bio: c.role,
    personality: c.personality, speechStyle: c.speechStyle, register: "neutral",
    voice: { gender: c.gender, azureVoice: AZURE[c.gender][c.age >= 50 ? "old" : "young"] },
    accentFeatures: [], isRomanceable: false,
  }));
}

/** Convert a draft into a schema-valid Chapter (throws ZodError if it can't be). */
export function draftToChapter(d: DraftChapter, id: string, number: number): Chapter {
  const beats: Beat[] = [];
  d.beats.forEach((b, i) => {
    const bid = `b${i + 1}`;
    const lines = (b.lines ?? []).filter((l) => l.zh.trim());
    switch (b.type) {
      case "narration": if (lines.length) beats.push({ id: bid, type: "narration", text: lines.map(({ zh, en }) => ({ zh, en })) }); break;
      case "cliffhanger": if (lines.length) beats.push({ id: bid, type: "cliffhanger", text: lines.map(({ zh, en }) => ({ zh, en })) }); break;
      case "dialogue": if (lines.length) beats.push({ id: bid, type: "dialogue", lines }); break;
      case "choice":
        if (b.prompt && (b.options?.length ?? 0) >= 2) beats.push({
          id: bid, type: "choice", prompt: b.prompt,
          options: b.options!.slice(0, 4).map((o, j) => ({
            id: `o${j + 1}`, zh: o.zh, en: o.en,
            effects: { flags: o.flag ? { [o.flag]: true } : undefined, meters: o.meterCharacter && o.meterDelta ? { [o.meterCharacter]: o.meterDelta } : undefined },
            response: o.response ? [o.response] : undefined,
          })),
        });
        break;
      case "speak": if (b.prompt && b.modelAnswers?.length) beats.push({ id: bid, type: "speak", prompt: b.prompt, modelAnswers: b.modelAnswers.slice(0, 3), targetPattern: b.targetPattern }); break;
      case "live_scene":
        if (b.characters?.length && b.goal && b.openingLine && b.successCriteria?.length) beats.push({
          id: bid, type: "live_scene", characters: b.characters, goal: b.goal, successCriteria: b.successCriteria.slice(0, 4),
          openingLine: b.openingLine, hints: b.hints?.length ? b.hints : [{ zh: b.goal.zh, en: b.goal.en }],
          targetPatterns: d.patterns.slice(0, 2), maxMinutes: 4,
        });
        break;
      case "challenge": {
        if (!b.game) break;
        const framing = b.framing ?? { zh: "来个小挑战！", en: "A quick challenge!" };
        let config: Record<string, unknown> | null = null;
        if (b.game === "sentence_forge" && b.sentence) config = { chunks: chunkSentence(b.sentence), answer: b.sentence };
        if (b.game === "tone_sniper" && b.words?.length) config = { words: b.words.slice(0, 8) };
        if (b.game === "upgrade_it" && b.plain && b.model) config = { plain: b.plain, pattern: d.patterns[0], model: b.model };
        if (b.game === "retell") config = { prompt: b.prompt?.zh ?? "用自己的话讲讲刚才发生了什么。", seconds: 45 };
        if (b.game === "say_it_like_a_local" && b.localOptions?.length === 3) config = { prompt: b.prompt?.en ?? "Pick the most natural line.", options: b.localOptions };
        if (config) beats.push({ id: bid, type: "challenge", game: b.game, framing, config, targets: d.vocab.slice(0, 4) });
        break;
      }
    }
  });
  return Chapter.parse({
    id, number, title: d.title, summary: d.summary, hook: d.hook, cliffhanger: d.cliffhanger, estMinutes: 5,
    targets: { patterns: d.patterns, vocab: d.vocab, canDo: [], culture: [] }, beats,
  });
}

/** All learner-facing Chinese lines in a chapter (for validation). */
export function chapterLines(c: Chapter): { speaker: string; zh: string; en: string }[] {
  const out: { speaker: string; zh: string; en: string }[] = [];
  for (const b of c.beats) {
    if (b.type === "narration" || b.type === "cliffhanger") b.text.forEach((l) => out.push({ speaker: "narrator", zh: l.zh, en: l.en }));
    if (b.type === "dialogue") b.lines.forEach((l) => out.push(l));
    if (b.type === "choice") b.options.forEach((o) => { out.push({ speaker: "you", zh: o.zh, en: o.en }); o.response?.forEach((l) => out.push(l)); });
    if (b.type === "live_scene") out.push(b.openingLine);
  }
  return out;
}

/** Structural + passage checks for a generated chapter. */
export function validateChapter(c: Chapter, opts: { castIds: string[]; known: ReadonlySet<string>; patterns: ReadonlyMap<string, PatternLike>; maxChars?: number; extraKnown?: string[]; requireLive?: boolean }): { ok: boolean; issues: Issue[]; knownShare: number } {
  const issues: Issue[] = [];
  const types = new Set(c.beats.map((b) => b.type));
  if (!types.has("speak") && !types.has("live_scene")) issues.push({ code: "no_speaking", severity: "error", message: `Chapter "${c.title.en}" needs a speak or live_scene beat (pushed output).` });
  if (opts.requireLive && !types.has("live_scene")) issues.push({ code: "no_live_scene", severity: "error", message: "Include one live_scene rehearsal beat." });
  if (c.beats.length < 4) issues.push({ code: "too_few_beats", severity: "error", message: `Chapter "${c.title.en}" has only ${c.beats.length} usable beats (need 5-9).` });
  const castIds = new Set(opts.castIds);
  for (const b of c.beats) if (b.type === "live_scene") for (const id of b.characters) if (!castIds.has(id)) issues.push({ code: "unknown_speaker", severity: "error", message: `live_scene character "${id}" is not in the cast.` });
  const v = validatePassage({
    lines: chapterLines(c), known: opts.known, extraKnown: [...c.targets.vocab, ...(opts.extraKnown ?? [])], targetPatterns: c.targets.patterns.slice(0, 2),
    patterns: opts.patterns, maxChars: opts.maxChars ?? 900, castIds: opts.castIds,
  });
  issues.push(...v.issues);
  return { ok: !issues.some((i) => i.severity === "error"), issues, knownShare: v.knownShare };
}
