/**
 * Rates the 60-second placement speaking sample (spec 6.1, step d): four skill scores
 * (fluency, grammar range, vocabulary, register), a short specific summary, one
 * strength quoting him, and up to 3 feedback items that become his first error-log
 * entries.
 *
 * Live: the strong model (one call per onboarding, so quality beats latency here),
 * with the Feedback Engine's cached pattern list and item rules, so its pattern ids
 * and severities match every other feature. Mock: deterministic measurements of the
 * transcript (sentence length, linking words, curriculum patterns, word levels from
 * HSK 3.0, register markers) plus the engine's own rule-based error detectors run per
 * sentence. Either way the items go through the engine's postProcess rules (≤ 25-word
 * explanations, confidence gate, register lens, dedupe, max 3).
 */
import "server-only";
import { generateJson } from "@/server/ai/text";
import { detectErrors, registerMeter, specificPraise } from "@/server/feedback/heuristics";
import { feedbackCacheableContext, getPattern, registerAddsUsed, structuresUsed } from "@/server/feedback/patterns";
import { postProcess } from "@/server/feedback/rules";
import { SpeakingEstimate, SpeakingRequest, type SpeakingResponse } from "@/lib/placement/speaking";
import { segment } from "@/lib/zh/text";
import hskList from "@/data/lexicon/hsk30.json";

const HSK = new Map((hskList as { zh: string; hsk: number }[]).map((w) => [w.zh, w.hsk]));

/** Linking words that turn short clauses into longer, connected speech. */
const CONNECTORS = ["因为", "所以", "虽然", "但是", "可是", "不过", "如果", "要是", "就", "而且", "然后", "后来", "其实", "比如", "除了", "不但", "既然", "只要", "只有", "无论", "不管", "尽管", "毕竟", "于是", "另外", "甚至", "反而", "总之", "结果", "一边"];

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

export type SpeakingMetrics = {
  han: number; // Chinese characters
  sentences: number;
  avgClauseLen: number; // characters per comma/full-stop clause
  connectors: string[]; // distinct linking words used
  patterns: string[]; // curriculum pattern ids used
  words: number;
  uniqueWords: number;
  advancedWords: string[]; // HSK 5+ words used
  cpm: number | null; // characters per minute (voice only)
};

export function measure(transcript: string, durationSec?: number): SpeakingMetrics {
  const t = transcript.trim();
  const han = [...t].filter((c) => /\p{Script=Han}/u.test(c)).length;
  const sentences = Math.max(1, t.split(/[。！？!?.]+/u).filter((s) => s.trim()).length);
  const clauses = t.split(/[，。！？,!?.；;]+/u).map((s) => s.trim()).filter(Boolean);
  const words = segment(t).filter((s) => s.isWord && /\p{Script=Han}/u.test(s.text)).map((s) => s.text);
  return {
    han,
    sentences,
    avgClauseLen: clauses.length ? han / clauses.length : han,
    connectors: CONNECTORS.filter((c) => t.includes(c) && !(c === "就" && !/就[^是]/u.test(t))),
    patterns: structuresUsed(t),
    words: words.length,
    uniqueWords: new Set(words).size,
    advancedWords: [...new Set(words.filter((w) => (HSK.get(w) ?? 0) >= 5))],
    cpm: durationSec && durationSec >= 5 ? (han / durationSec) * 60 : null,
  };
}

/** Skill scores from the measurements. Calibrated so a typical B1 sample lands 45-65. */
export function scoreFromMetrics(m: SpeakingMetrics, transcript: string): SpeakingEstimate["skills"] {
  // Fluency: speed when we heard him (natives ≈ 220-280 cpm, a fluent B1 ≈ 120);
  // typed answers fall back to how much he could sustain in one go.
  const fluency = m.cpm !== null ? 20 + (Math.min(m.cpm, 260) / 260) * 75 : 25 + Math.min(m.han, 160) / 160 * 55;
  const grammarRange = 25 + m.connectors.length * 7 + m.patterns.length * 8 + Math.min(12, Math.max(0, m.avgClauseLen - 5) * 2);
  const vocabulary = 25 + Math.min(m.uniqueWords, 60) * 0.6 + m.advancedWords.length * 6;
  const meter = registerMeter([transcript]);
  // Softness +1 = cutesy; male fillers (哎, 得了, 反正…) pull it down and earn a little extra.
  const register = 70 - meter.softness * 40 + registerAddsUsed(transcript).length * 5;
  return { fluency: clamp(fluency), grammarRange: clamp(grammarRange), vocabulary: clamp(vocabulary), register: clamp(register) };
}

/** Split into sentences so each item quotes one sentence, not the whole minute. */
function sentencesOf(t: string): string[] {
  return (t.match(/[^。！？!?]+[。！？!?]?/gu) ?? []).map((s) => s.trim()).filter((s) => /\p{Script=Han}/u.test(s));
}

export function mockSpeaking(input: SpeakingRequest): SpeakingEstimate {
  const req = SpeakingRequest.parse(input);
  const m = measure(req.transcript, req.durationSec);
  const skills = scoreFromMetrics(m, req.transcript);
  const raw = sentencesOf(req.transcript).flatMap((s) => detectErrors(s));
  // Production is his main gap: when the sample has no linking words, say so as an
  // upgrade with a concrete model sentence (severity 3, so it's advice, not an error).
  if (m.connectors.length <= 1 && m.sentences >= 2) {
    const first = sentencesOf(req.transcript).slice(0, 2).join("");
    raw.push({
      category: "complexity", severity: 3, confidence: 0.75, original: first, corrected: first,
      natural: first,
      // The upgrade lives in `advanced` (rules.isValidVariant keeps severity-3 items that way).
      advanced: /周末|周六|周日|星期/u.test(req.prompt + req.transcript)
        ? "尽管周六下雨了，我们还是出去吃了顿火锅，挺开心的。"
        : "那个小城尽管不大，可是特别热闹，吃的东西也多。",
      explanation_en: "Short separate sentences. Link them with 尽管…还是… or 因为…所以… so they flow like a native's.",
      pattern_id: getPattern("jinguanhaishi") ? "jinguanhaishi" : undefined, acceptable_variants: [],
    });
  }
  const items = postProcess(raw, { text: req.transcript });
  const parts = [
    `${m.sentences} sentence${m.sentences === 1 ? "" : "s"}, about ${Math.round(m.avgClauseLen)} characters per clause`,
    m.connectors.length ? `linking words: ${m.connectors.slice(0, 4).join("、")}` : "no linking words yet",
    m.advancedWords.length ? `HSK 5+ words: ${m.advancedWords.slice(0, 3).join("、")}` : "mostly HSK 1-4 words",
  ];
  return SpeakingEstimate.parse({
    skills,
    summary: `${parts.join("; ")}.${m.cpm !== null ? ` Pace about ${Math.round(m.cpm)} characters a minute.` : ""}`,
    didWell: specificPraise(sentencesOf(req.transcript).sort((a, b) => b.length - a.length)[0] ?? req.transcript, items.some((i) => i.severity <= 2)),
    items,
    structuresUsed: m.patterns.slice(0, 10),
  });
}

const SYSTEM = `You are Primer's placement rater for spoken Mandarin. The learner (English speaker, about CEFR B1 / HSK 4, fluent but simple sentences, learned partly from women so may sound soft) answered an open prompt for about a minute. You get the transcript (from speech recognition, so homophone slips may be recognition errors: only flag a tone slip when the wrong word is clearly what he said) or typed text.
Rate 0-100 for:
- fluency: pace and how far sentences keep going without restarts (typed: how much he sustained). 50 = typical B1.
- grammarRange: variety of structures (linking words, complements, 把/被, 是…的, 虽然…但是…). 50 = B1 using a few connectors.
- vocabulary: range and level beyond HSK 1-3 basics. 50 = solid HSK 4.
- register: 100 = relaxed, natural adult male; lower for cutesy/soft (人家, 啦~, 嗯嗯) or stiff textbook phrasing.
Return a summary (1-2 specific sentences, English, quoting his words), didWell (one specific strength quoting him, never generic), up to 3 items following the item rules (most useful first; real errors before upgrades), and structuresUsed (pattern ids he used).`;

export async function rateSpeaking(input: SpeakingRequest): Promise<SpeakingResponse> {
  const req = SpeakingRequest.parse(input);
  const m = measure(req.transcript, req.durationSec);
  const res = await generateJson({
    task: "placement.speaking",
    schema: SpeakingEstimate,
    tier: "strong",
    maxTokens: 1500,
    system: SYSTEM,
    cacheableContext: feedbackCacheableContext(),
    prompt: [
      `Prompt he answered: ${req.prompt}`,
      `Input: ${req.via === "voice" ? `spoken, ${req.durationSec ? Math.round(req.durationSec) : "?"} s` : "typed"}`,
      // Measured facts keep the model's numbers anchored to the actual sample.
      `Measured: ${m.han} characters, ${m.sentences} sentences, linking words [${m.connectors.join("、")}], patterns [${m.patterns.join(", ")}], HSK5+ words [${m.advancedWords.join("、")}]${m.cpm !== null ? `, ${Math.round(m.cpm)} characters/minute` : ""}.`,
      `Transcript: ${req.transcript}`,
    ].join("\n"),
    mock: () => mockSpeaking(req),
  });
  // Same item rules as every other feedback path, whoever wrote the items.
  const items = postProcess(res.data.items, { text: req.transcript });
  return { ...res.data, items, mock: res.mock };
}
