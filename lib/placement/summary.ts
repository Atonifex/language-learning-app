/**
 * The one-screen placement summary in the Narrator's voice (spec 6.1). It must be
 * specific (his numbers, his sentences), warm and concrete, and end with the three
 * things to work on first, each with the evidence that put it there. Pure: built from
 * the same results and learner model that were saved, so what he reads is what the
 * app now believes.
 */
import type { LearnerModel, Profile } from "@/lib/schemas";
import { isLoggable } from "@/lib/feedback/signature";
import { placementErrorItems, usableGrid, type AccentResult, type PlacementResults } from "./learner-model";

export type Bilingual = { zh: string; en: string };
export type Focus = { id: string; title: string; detail: string; said?: string; better?: string };
export type NarratorSummary = { lines: Bilingual[]; focus: Focus[] };

const CATEGORY_TITLE: Record<string, string> = {
  grammar: "A grammar habit to fix",
  word_choice: "Pick the native word",
  register: "Sound more like a guy",
  naturalness: "Say it the native way",
  complexity: "Longer, linked sentences",
  tone: "Tones while you talk",
  pronunciation: "A sound to clean up",
  fluency: "Keep it flowing",
  comprehension: "Catch the meaning",
};

const ACCENT_LABEL: Record<string, string> = {
  half_third: "the half third tone",
  third_sandhi: "third-tone chains (你好 → ní hǎo)",
  neutral_tone: "neutral (light) tones",
  tone2_tone3: "second vs third tone",
  yi_bu_sandhi: "一 and 不 tone changes",
  n_ng: "-n vs -ng",
  u_umlaut: "the ü sound",
  aspiration: "b/d/g vs p/t/k",
};

const levelName = (l: number) => (l >= 7 ? "HSK 7-9" : `HSK ${l}`);
const short = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n)}…` : s);

function worstAccent(a: AccentResult[]): AccentResult | undefined {
  return [...a].filter((x) => x.weakTargets.length > 0).sort((x, y) => (x.score ?? 100) - (y.score ?? 100))[0];
}

function avgSentenceLen(t: string): number {
  const parts = t.split(/[。！？!?.]+/u).filter((s) => s.trim());
  const han = [...t].filter((c) => /\p{Script=Han}/u.test(c)).length;
  return parts.length ? Math.round(han / parts.length) : han;
}

/** Candidate focus areas in priority order; the first three distinct ones win. */
export function focusAreas(r: PlacementResults): Focus[] {
  const out: Focus[] = [];
  const push = (f: Focus | undefined) => { if (f && !out.some((x) => x.id === f.id)) out.push(f); };

  // 1. His own speaking error: production is the main gap (spec learner profile).
  const err = placementErrorItems(r.speaking).find(isLoggable);
  if (err) {
    push({
      id: err.category === "register" ? "male_register" : err.category === "complexity" ? "complex_sentences" : `speaking:${err.category}`,
      title: CATEGORY_TITLE[err.category] ?? "One thing to fix",
      detail: err.explanation_en,
      said: short(err.original),
      better: err.advanced ?? err.natural,
    });
  }
  // 2. Accent: the weakest read-aloud target.
  const acc = worstAccent(r.accent);
  const target = acc?.weakTargets[0];
  if (acc && target) push({ id: target, title: `Accent: ${ACCENT_LABEL[target] ?? target.replace(/_/g, " ")}`, detail: acc.tip, said: acc.zh });
  // 3. Skill gaps the numbers show.
  const sk = r.speaking?.estimate.skills;
  if (sk && sk.grammarRange < 55) {
    const len = avgSentenceLen(r.speaking!.transcript);
    push({ id: "complex_sentences", title: "Longer, linked sentences", detail: `Your sentences averaged ${len} characters. Stories will push 尽管…还是… and 不但…而且… until long sentences feel normal.` });
  }
  if (sk && sk.register < 60) push({ id: "male_register", title: "Sound more like a guy", detail: "Your sample leaned soft. Characters will model 哎、得了、反正 and relaxed particles for you to borrow." });
  const missedHard = r.listening.find((a) => a.difficulty === "B1+" && !a.correct);
  if (missedHard) push({ id: "fast_speech", title: "Ear for structured speech", detail: "The B1+ clip turned on 不在于…而在于… (the point comes after 而在于). We'll train your ear on frames like it." });
  const grid = usableGrid(r);
  if (grid && grid.hskBand < 7) {
    const next = grid.hskBand + 1;
    const pct = Math.round((grid.known[next] ?? 0) * 100);
    if (pct < 75) push({ id: `vocab_hsk${next}`, title: `${levelName(next)} words`, detail: `You know about ${pct}% of ${levelName(next)}. Stories will lean on those words so they stick.` });
  }
  const missedRead = r.reading.find((a) => !a.correct);
  if (missedRead) push({ id: "reading_frames", title: "Reading the frame", detail: "再…也… and 好像…一样 carry the meaning in that passage. Tap any word in a story to check it." });
  // 4. Fallbacks from the spec's learner profile, for skipped placements.
  push({ id: "complex_sentences", title: "Longer, linked sentences", detail: "Your main gap: building long sentences fast. Every story scene will make you link two ideas." });
  push({ id: "male_register", title: "Sound more like a guy", detail: "Relaxed male fillers and banter, modelled by the characters, never forced." });
  push({ id: "half_third", title: "Accent: the half third tone", detail: "Most third tones are low and short, not a full dip. The Accent Lab will show you on a pitch line." });
  return out.slice(0, 3);
}

const GOAL_CLOSER: Record<string, (p: string, min: number) => Bilingual> = {
  family: (p, min) => ({ zh: `每天${min}分钟。等你见${p}家人的那天，他们会听出不一样。`, en: `${min} minutes a day. The day you meet ${p}'s family, they'll hear the difference.` }),
  travel: (_p, min) => ({ zh: `每天${min}分钟。到了成都，点火锅的时候你就是本地人。`, en: `${min} minutes a day. By Chengdu, you'll order hotpot like a local.` }),
  business: (_p, min) => ({ zh: `每天${min}分钟。下次开会，你说的话会更有分量。`, en: `${min} minutes a day. In your next meeting, your words will carry more weight.` }),
  social_media: (_p, min) => ({ zh: `每天${min}分钟。很快你刷微博就不用查字典了。`, en: `${min} minutes a day. Soon you'll scroll Weibo without a dictionary.` }),
  news: (_p, min) => ({ zh: `每天${min}分钟。很快你就能跟别人聊新闻了。`, en: `${min} minutes a day. Soon you'll be arguing about the news in Chinese.` }),
};

export function narratorSummary(r: PlacementResults, m: LearnerModel, profile: Pick<Profile, "partnerName" | "goals" | "dailyMinutes">): NarratorSummary {
  const lines: Bilingual[] = [{ zh: "好，我都听完了。下面是说书人的看法。", en: "Right, I've heard it all. Here's the storyteller's verdict." }];

  const grid = usableGrid(r);
  if (r.grid && !grid) {
    lines.push({ zh: "我编的词你点了不少，所以词汇量我先不下结论，边学边看。", en: "You ticked a lot of my made-up words, so I won't guess your vocabulary yet; I'll measure it as we go." });
  } else if (grid) {
    const b = grid.hskBand;
    const words = grid.vocab.toLocaleString("en-US");
    const trimmed = grid.lowConfidence ? " (You ticked a few of my made-up words, so I trimmed the estimate.)" : "";
    if ((grid.known[b] ?? 0) < 0.7) {
      lines.push({ zh: `你认识大约${grid.vocab}个词。我们先把HSK 1、2打牢。`, en: `You know roughly ${words} words. We'll make HSK 1 and 2 rock-solid first.${trimmed}` });
    } else if (b < 7) {
      const pct = Math.round((grid.known[b + 1] ?? 0) * 100);
      lines.push({ zh: `你认识大约${grid.vocab}个词：${levelName(b)}没问题，${levelName(b + 1)}也认识${pct}%。`, en: `You know roughly ${words} words: ${levelName(b)} is solid, and you already know ${pct}% of ${levelName(b + 1)}.${trimmed}` });
    } else {
      lines.push({ zh: `你认识大约${grid.vocab}个词，连HSK 7-9都不怕。`, en: `You know roughly ${words} words; even HSK 7-9 doesn't scare you.` });
    }
  }
  lines.push({ zh: `我先把你放在${m.estLevel}，故事就从这儿讲起。`, en: `I'm starting you at ${m.estLevel}; the stories begin right here.` });

  // One genuine strength, with the evidence.
  const heard = r.listening.filter((a) => a.correct).length;
  const strengths: { score: number; line: Bilingual }[] = [];
  if (r.listening.length) {
    const hard = r.listening.some((a) => a.difficulty === "B1+" && a.correct);
    strengths.push({ score: m.skillScores.listening, line: { zh: `你的耳朵很好用：三段录音听懂了${heard}段。`, en: `Your ear is a real asset: you caught ${heard} of ${r.listening.length} clips${hard ? ", including the B1+ one" : ""}.` } });
  }
  if (r.speaking) strengths.push({ score: m.skillScores.speaking, line: { zh: "你敢开口，这比什么都重要。", en: `You open your mouth, which matters most. ${r.speaking.estimate.didWell}` } });
  if (r.reading.length) {
    const ok = r.reading.filter((a) => a.correct).length;
    const zh = ok === r.reading.length ? "那段短文的问题，你全答对了。" : `那段短文，你答对了${ok}个问题。`;
    strengths.push({ score: m.skillScores.reading, line: { zh, en: `On the reading you got ${ok} of ${r.reading.length} right.` } });
  }
  const best = strengths.sort((a, b) => b.score - a.score)[0];
  lines.push(best ? best.line : { zh: "这次你跳过了测试，没关系，我会边讲故事边了解你。", en: "You skipped the check-up. No problem: I'll get to know you as the stories go." });

  const goal = profile.goals[0] ?? "family";
  lines.push((GOAL_CLOSER[goal] ?? GOAL_CLOSER.family!)(profile.partnerName, profile.dailyMinutes));
  return { lines, focus: focusAreas(r) };
}
