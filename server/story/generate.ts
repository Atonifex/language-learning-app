/**
 * Runtime generation of `generated` beats (spec 6.4 hybrid authoring). The bible
 * fixes the plot spine and key lines; Claude (strong tier) writes the connective
 * scene prose around them, adapted to the learner model, and every passage goes
 * through the validator. On failure we regenerate up to 2 times with the issues
 * spelled out, then fall back to a deterministic passage plus the beat's brief as an
 * English plot note, so the story never stalls.
 *
 * Mock mode (no ANTHROPIC key) builds the passage from the target patterns' authored
 * examples spoken by the beat's characters: real, natural Chinese that is guaranteed
 * to contain the target structures, so the whole flow is testable offline.
 */
import "server-only";
import { z } from "zod";
import type { Beat, DialogueLine } from "@/lib/schemas";
import { knownRatio, words } from "@/lib/zh/text";
import { hasPattern } from "@/lib/story/patterns";
import { fillNames, findBeat } from "@/lib/story/playable";
import { MAX_LEECH_WORDS, type GeneratedPassage, type LearnerBrief, type LeechWord, type PlayableStory, type PlayableChapter, type RunBrief } from "@/lib/story/types";
import { generateJson } from "@/server/ai/text";
import { HttpError } from "@/server/http/route";
import { describePatterns, getPatterns } from "./content";
import { knownSetFor } from "./known";
import { validatePassage, type Issue } from "./validate";

export const MAX_REGENERATIONS = 2;

/** What Claude returns; converted to DialogueLines after validation. */
export const PassageDraft = z.object({
  lines: z.array(z.object({ speaker: z.string(), zh: z.string(), en: z.string(), emotion: z.string().optional() })).min(1).max(12),
});
export type PassageDraft = z.infer<typeof PassageDraft>;

type GeneratedBeat = Extract<Beat, { type: "generated" }>;

export type GenerateArgs = {
  story: PlayableStory;
  chapterId: string;
  beatId: string;
  run?: RunBrief;
  learner?: LearnerBrief;
  known?: string[];
  partnerName?: string;
  /** Up to 3 leech words to work into the passage (they also become validator targets). */
  leechWords?: LeechWord[];
};

/** Static, cacheable bible context: cast voices, setting, content rules. */
export function storyContext(story: PlayableStory, names: { partnerName?: string }): string {
  const cast = story.cast.map((c) => `- ${c.id}: ${c.name}${c.nameEn ? ` (${c.nameEn})` : ""}, ${c.age}, ${c.role}. Personality: ${c.personality} Speech: ${c.speechStyle} Register: ${c.register}.${c.accentFeatures.length ? ` Accent: ${c.accentFeatures.join(", ")}.` : ""}`).join("\n");
  return fillNames(
    `STORY: ${story.title.zh} · ${story.title.en} (${story.level}${story.levelMax ? `–${story.levelMax}` : ""})\nSETTING: ${story.setting.place}, ${story.setting.time}. ${story.setting.description}\nCAST (use these ids as speakers):\n${cast}\nCONTENT RULES: ${story.contentRules ?? "Adults only in romance; flirting, tension and a kiss are fine, intimacy fades to black. Nothing explicit. No politics."}`,
    names,
  );
}

export const WRITER_SYSTEM = `You write scene prose and dialogue for Primer, a Mandarin story app for one adult learner, Ivan (about CEFR B1 / HSK 4: strong listening, weaker at producing complex sentences; wants a natural male register).
Write natural spoken Mandarin, never textbook-stiff: short narration sentences, real fillers (那个, 就是说, 哎呀, 行吧) in dialogue, each character in their own voice.
Rules:
- Return JSON {"lines":[{"speaker","zh","en","emotion?"}]}. speaker is a cast id, "narrator" or "you" (Ivan).
- Keep 85-95% of words at HSK 1-4 level; a few new words are fine if context makes them clear.
- Use every target structure at least once, naturally, ideally in an emotionally memorable line.
- Stay under the Chinese character cap.
- Lines for "you" are natural male register (行, 没问题, 其实吧); never 人家, dragged 啦~, 哒 or doubled words.
- Romance fades to black; nothing explicit. Respectful about every culture. No politics.
- en is a faithful, natural English translation of zh.`;

/** Lines from the beats just before this one, so generated prose continues the scene. */
function priorContext(beats: readonly Beat[], index: number, names: { partnerName?: string }): string {
  const lines: string[] = [];
  for (let i = Math.max(0, index - 2); i < index; i++) {
    const b = beats[i]!;
    if (b.type === "dialogue") b.lines.forEach((l) => lines.push(`${l.speaker}: ${l.zh}`));
    if (b.type === "narration" || b.type === "cliffhanger") b.text.forEach((l) => lines.push(`narrator: ${l.zh}`));
    if (b.type === "choice") lines.push(`(choice: ${b.prompt.en})`);
  }
  return fillNames(lines.slice(-8).join("\n"), names);
}

const MOCK_OPENERS: DialogueLine[] = [
  { speaker: "narrator", zh: "大家都安静了一会儿。", en: "Everyone goes quiet for a moment." },
  { speaker: "narrator", zh: "空气里有一点儿紧张，也有一点儿好笑。", en: "There's a little tension in the air, and something a little funny too." },
  { speaker: "narrator", zh: "你深吸一口气，告诉自己：慢慢来。", en: "You take a deep breath and tell yourself: take it slow." },
];
const MOCK_REPLIES: DialogueLine[] = [
  { speaker: "you", zh: "行，我明白了。", en: "OK, got it." },
  { speaker: "you", zh: "没问题，交给我吧。", en: "No problem, leave it to me." },
  { speaker: "you", zh: "其实吧，我也是这么想的。", en: "Actually, I was thinking the same." },
];

function pick<T>(list: readonly T[], seed: string): T {
  let h = 0;
  for (const ch of seed) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length]!;
}

/**
 * Deterministic passage for mock mode and the final fallback: an opener, one authored
 * example per target structure voiced by the beat's characters, and a reply from Ivan.
 *
 * It follows the same brief a real writer gets: for each structure it uses the
 * authored example that actually contains the structure (as the validator detects it)
 * and that Ivan can read best (highest known-word share), within the length cap. It
 * used to take examples[0] blindly, which put proper nouns like 稻城亚丁 in front of a
 * B1 reader (70% known) and failed the validator for reasons a writer would avoid.
 */
export async function mockPassage(story: PlayableStory, beat: GeneratedBeat, names: { partnerName?: string }, known?: ReadonlySet<string>, leechWords: readonly LeechWord[] = []): Promise<PassageDraft & { note: string }> {
  const patterns = await getPatterns();
  const castIds = new Set(story.cast.map((c) => c.id));
  const speakers = beat.characters.filter((c) => castIds.has(c));
  const lines: DialogueLine[] = [pick(MOCK_OPENERS, beat.id + story.slug)];
  let budget = beat.maxChars - 30;
  beat.targetPatterns.forEach((id, i) => {
    const p = patterns.get(id);
    if (!p) return;
    const fits = p.examples.filter((ex) => ex.zh.length <= budget);
    const ranked = fits
      .map((ex, k) => ({ ex, k, has: hasPattern(ex.zh, p), share: known ? knownRatio(ex.zh, known) : 1 }))
      // Contains the structure first, then most readable, then authored order (stable).
      .sort((a, b) => Number(b.has) - Number(a.has) || b.share - a.share || a.k - b.k);
    const ex = ranked[0]?.ex;
    if (!ex) return;
    budget -= ex.zh.length;
    lines.push({ speaker: speakers[i % Math.max(1, speakers.length)] ?? "narrator", zh: ex.zh, en: ex.en });
  });
  // Leech words: the note's own example sentence when it has one that fits, else Ivan
  // naming the word he keeps losing (an honest, simple line that puts it in the scene).
  for (const w of leechWords.slice(0, MAX_LEECH_WORDS)) {
    if (lines.some((l) => l.zh.includes(w.zh))) continue;
    const ex = w.example && w.example.includes(w.zh) && w.example.length <= budget ? w.example : undefined;
    const zh = ex ?? `「${w.zh}」……这个词我老是忘，今天一定记住。`;
    budget -= zh.length;
    lines.push({ speaker: ex ? speakers[0] ?? "narrator" : "you", zh, en: ex ? (w.en ? `(${w.en})` : "(example)") : `"${w.zh}"${w.en ? ` (${w.en})` : ""}... I keep forgetting this word. Today it sticks.` });
  }
  lines.push(pick(MOCK_REPLIES, beat.id));
  return { lines: lines.map((l) => ({ ...l, zh: fillNames(l.zh, names) })), note: fillNames(beat.brief, names) };
}

/** Leech words that are real Chinese words, deduped, at most 3 (the route already bounds them). */
export function cleanLeechWords(list: readonly LeechWord[] | undefined): LeechWord[] {
  const seen = new Set<string>();
  return (list ?? []).filter((w) => /\p{Script=Han}/u.test(w.zh) && !seen.has(w.zh) && !!seen.add(w.zh)).slice(0, MAX_LEECH_WORDS);
}

/**
 * The per-passage brief the writer gets (the cacheable bible context goes separately).
 * Exported so tests can check what Claude is asked for, e.g. that leech words are in it.
 */
export function writerBrief(o: {
  chapter: PlayableChapter;
  index: number;
  beat: GeneratedBeat;
  names: { partnerName?: string };
  run?: RunBrief;
  learner?: LearnerBrief;
  knownCount: number;
  patternText: string;
  leechWords?: readonly LeechWord[];
}): string {
  const { chapter, beat, names } = o;
  const flags = Object.entries(o.run?.flags ?? {}).map(([k, v]) => `${k}=${String(v)}`).join(", ") || "none";
  const meters = Object.entries(o.run?.meters ?? {}).map(([k, v]) => `${k}:${v}`).join(", ") || "none";
  const learner = o.learner ? `Level ${o.learner.estLevel}, HSK band ${o.learner.hskBand}. Weak points: ${o.learner.weakPoints.join(", ") || "none"}.` : "Level B1, HSK band 4.";
  const leech = (o.leechWords ?? []).map((w) => `${w.zh}${w.en ? ` (${w.en})` : ""}`);
  return [
    `CHAPTER ${chapter.number}: ${chapter.title.zh} (${chapter.title.en}). ${fillNames(chapter.summary, names)}`,
    `WHAT CAME JUST BEFORE:\n${priorContext(chapter.beats, o.index, names) || "(chapter start)"}`,
    `BRIEF FOR THIS PASSAGE (what must happen): ${fillNames(beat.brief, names)}`,
    `CHARACTERS PRESENT: ${beat.characters.join(", ") || "any"}`,
    `RUN STATE: flags ${flags}; relationship meters ${meters}. Let these colour tone and reactions; follow branch instructions in the brief.`,
    `LEARNER: ${learner} Known vocabulary: about ${o.knownCount} words. Words the chapter teaches (OK to use): ${chapter.targets.vocab.join("、") || "none"}.`,
    `TARGET STRUCTURES (use each once):\n${o.patternText || "none"}`,
    ...(leech.length ? [`WORK THESE WORDS IN NATURALLY (each once; words he keeps forgetting, so give them a vivid, memorable moment): ${leech.join("、")}`] : []),
    `LENGTH: at most ${beat.maxChars} Chinese characters in total, 3-10 lines.`,
  ].join("\n\n");
}

function draftToLines(d: PassageDraft): DialogueLine[] {
  return d.lines.map((l) => ({ speaker: l.speaker.trim(), zh: l.zh.trim(), en: l.en.trim(), emotion: l.emotion }));
}

export type GenerateOutcome = GeneratedPassage & { issues: Issue[] };

export async function generateBeat(a: GenerateArgs): Promise<GenerateOutcome> {
  const found = findBeat(a.story, a.chapterId, a.beatId);
  if (!found || found.beat.type !== "generated") throw new HttpError(404, "beat_not_found");
  const { chapter, index } = found;
  const beat: GeneratedBeat = found.beat;
  const names = { partnerName: a.partnerName };
  const [patterns, known, patternText] = await Promise.all([getPatterns(), knownSetFor(a.known, a.learner?.hskBand ?? 4), describePatterns(beat.targetPatterns)]);

  const castNames = Object.fromEntries(a.story.cast.map((c) => [c.id, fillNames(c.name, names)]));
  const leechWords = cleanLeechWords(a.leechWords);
  // Leech words are words he is studying: like the chapter's taught vocab, they never
  // count against comprehensibility.
  const extraKnown = [...chapter.targets.vocab, ...leechWords.map((w) => w.zh), ...Object.values(castNames).flatMap((n) => [n, ...words(n)])];
  // What the reader knows, as the validator counts it (the mock writer aims for it too).
  const readable = new Set([...known, ...extraKnown, ...Object.values(castNames)]);
  const check = (lines: DialogueLine[]) => validatePassage({
    lines, lang: a.story.lang, known, extraKnown, targetPatterns: beat.targetPatterns, targetWords: leechWords.map((w) => w.zh), patterns,
    maxChars: beat.maxChars, castIds: a.story.cast.map((c) => c.id), expectedCharacters: beat.characters, castNames,
  });

  const basePrompt = writerBrief({ chapter, index, beat, names, run: a.run, learner: a.learner, knownCount: known.size, patternText, leechWords });

  let attempts = 0;
  let lastIssues: Issue[] = [];
  let mocked = false;
  for (let i = 0; i <= MAX_REGENERATIONS; i++) {
    attempts++;
    const prompt = i === 0 ? basePrompt : `${basePrompt}\n\nYOUR PREVIOUS DRAFT FAILED THESE CHECKS, fix them:\n${lastIssues.filter((x) => x.severity === "error").map((x) => `- ${x.message}`).join("\n")}`;
    let draft: PassageDraft;
    try {
      const res = await generateJson({
        task: "story.generate",
        schema: PassageDraft,
        system: WRITER_SYSTEM,
        cacheableContext: storyContext(a.story, names),
        prompt,
        tier: "strong",
        maxTokens: 1800,
        mock: async () => {
          const m = await mockPassage(a.story, beat, names, readable, leechWords);
          return { lines: m.lines };
        },
      });
      draft = res.data;
      mocked = res.mock;
    } catch (err) {
      // Budget or provider failure: stop spending, use the fallback below.
      if (err instanceof Error && err.name === "BudgetExceededError") break;
      lastIssues = [{ code: "provider", severity: "error", message: "generation failed" }];
      break;
    }
    const lines = draftToLines(draft);
    const v = check(lines);
    lastIssues = v.issues;
    if (v.ok) {
      const note = mocked ? fillNames(beat.brief, names) : undefined;
      return { lines, note, knownShare: v.knownShare, attempts, fallback: false, mock: mocked, issues: v.issues };
    }
    if (mocked) break; // the mock is deterministic; retrying would return the same text
  }

  const fb = await mockPassage(a.story, beat, names, readable, leechWords);
  const v = check(fb.lines);
  return { lines: fb.lines, note: fb.note, knownShare: v.knownShare, attempts, fallback: true, mock: mocked, issues: lastIssues };
}

/** Generate every `generated` beat in a chapter (pre-generation when a chapter starts). */
export async function generateChapter(a: Omit<GenerateArgs, "beatId"> & { beatIds?: string[] }): Promise<Record<string, GenerateOutcome>> {
  const chapter = a.story.chapters.find((c) => c.id === a.chapterId);
  if (!chapter) throw new HttpError(404, "chapter_not_found");
  const ids = chapter.beats.filter((b) => b.type === "generated" && (!a.beatIds || a.beatIds.includes(b.id))).map((b) => b.id).slice(0, 6);
  const out: Record<string, GenerateOutcome> = {};
  await Promise.all(ids.map(async (beatId) => { out[beatId] = await generateBeat({ ...a, beatId }); }));
  return out;
}
