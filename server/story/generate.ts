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
import { words } from "@/lib/zh/text";
import { fillNames, findBeat } from "@/lib/story/playable";
import type { GeneratedPassage, LearnerBrief, PlayableStory, RunBrief } from "@/lib/story/types";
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
 */
export async function mockPassage(story: PlayableStory, beat: GeneratedBeat, names: { partnerName?: string }): Promise<PassageDraft & { note: string }> {
  const patterns = await getPatterns();
  const castIds = new Set(story.cast.map((c) => c.id));
  const speakers = beat.characters.filter((c) => castIds.has(c));
  const lines: DialogueLine[] = [pick(MOCK_OPENERS, beat.id + story.slug)];
  let budget = beat.maxChars - 30;
  beat.targetPatterns.forEach((id, i) => {
    const ex = patterns.get(id)?.examples[0];
    if (!ex || ex.zh.length > budget) return;
    budget -= ex.zh.length;
    lines.push({ speaker: speakers[i % Math.max(1, speakers.length)] ?? "narrator", zh: ex.zh, en: ex.en });
  });
  lines.push(pick(MOCK_REPLIES, beat.id));
  return { lines: lines.map((l) => ({ ...l, zh: fillNames(l.zh, names) })), note: fillNames(beat.brief, names) };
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
  const extraKnown = [...chapter.targets.vocab, ...Object.values(castNames).flatMap((n) => [n, ...words(n)])];
  const check = (lines: DialogueLine[]) => validatePassage({
    lines, lang: a.story.lang, known, extraKnown, targetPatterns: beat.targetPatterns, patterns,
    maxChars: beat.maxChars, castIds: a.story.cast.map((c) => c.id), expectedCharacters: beat.characters, castNames,
  });

  const flags = Object.entries(a.run?.flags ?? {}).map(([k, v]) => `${k}=${String(v)}`).join(", ") || "none";
  const meters = Object.entries(a.run?.meters ?? {}).map(([k, v]) => `${k}:${v}`).join(", ") || "none";
  const learner = a.learner ? `Level ${a.learner.estLevel}, HSK band ${a.learner.hskBand}. Weak points: ${a.learner.weakPoints.join(", ") || "none"}.` : "Level B1, HSK band 4.";
  const basePrompt = [
    `CHAPTER ${chapter.number}: ${chapter.title.zh} (${chapter.title.en}). ${fillNames(chapter.summary, names)}`,
    `WHAT CAME JUST BEFORE:\n${priorContext(chapter.beats, index, names) || "(chapter start)"}`,
    `BRIEF FOR THIS PASSAGE (what must happen): ${fillNames(beat.brief, names)}`,
    `CHARACTERS PRESENT: ${beat.characters.join(", ") || "any"}`,
    `RUN STATE: flags ${flags}; relationship meters ${meters}. Let these colour tone and reactions; follow branch instructions in the brief.`,
    `LEARNER: ${learner} Known vocabulary: about ${known.size} words. Words the chapter teaches (OK to use): ${chapter.targets.vocab.join("、") || "none"}.`,
    `TARGET STRUCTURES (use each once):\n${patternText || "none"}`,
    `LENGTH: at most ${beat.maxChars} Chinese characters in total, 3-10 lines.`,
  ].join("\n\n");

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
          const m = await mockPassage(a.story, beat, names);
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

  const fb = await mockPassage(a.story, beat, names);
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
