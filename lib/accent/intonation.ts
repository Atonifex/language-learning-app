/**
 * Intonation practice: questions vs statements, sentence-final particles, emotional
 * delivery, and pitch range. In Mandarin the tones already use most of the pitch
 * movement, so sentence intonation works mainly through overall register (a bit
 * higher for surprise, lower and narrower when resigned), speed and loudness, not the
 * big swoops of excited English. English speakers tend to (a) add a rising question
 * tune on top of 吗, which distorts its neutral tone, and (b) use an over-wide range
 * when animated. The checks here give feedback on exactly those two habits.
 */
import { DRILLS } from "./drills";
import type { StPoint } from "./contour";
import type { TimeSpan } from "./segment";
import { median } from "@/lib/audio/pitch";

export type Band = { min: number; max: number };
export type IntonationKind = "question_ma" | "echo_question" | "statement" | "particle" | "emotion";

export type IntonationItem = {
  id: string;
  zh: string;
  pinyin?: string;
  en: string;
  kind: IntonationKind;
  band: Band; // target pitch range in semitones (p5..p95)
  cue: string;
  pair?: string; // statement partner, for question/statement contrast
};

/** Calm conversational male Mandarin: tones need room, but not English-excited swoops. */
export const TARGET_BAND: Band = { min: 5, max: 11 };

function kindFor(zh: string): IntonationKind {
  if (/吗[？?]$/.test(zh)) return "question_ma";
  if (/[？?]$/.test(zh)) return "echo_question";
  if (/[吧啊呢呀][！!。]?$/.test(zh)) return "particle";
  return "statement";
}

const fromDrill: IntonationItem[] = (DRILLS.find((d) => d.target === "intonation")?.items ?? []).map((it, i) => ({
  id: `in-${i}`,
  zh: it.zh,
  pinyin: it.pinyin,
  en: it.en,
  kind: kindFor(it.zh),
  band: TARGET_BAND,
  cue: kindFor(it.zh) === "question_ma" ? "吗 carries the question. Keep it short and light; no extra rise." : kindFor(it.zh) === "echo_question" ? "No 吗, so the whole phrase sits a bit higher and the last word lifts." : "Particles are short and light; the feeling comes from the words before them.",
  pair: it.contrastWith?.split(" ")[0],
}));

const emotions: IntonationItem[] = [
  { id: "em-excited", zh: "太好了！我们赢了！", en: "Great! We won!", kind: "emotion", band: { min: 7, max: 13 }, cue: "Excited: louder and a bit faster, range opens up, but keep each tone's shape." },
  { id: "em-resigned", zh: "算了吧，下次再说。", en: "Forget it, some other time.", kind: "emotion", band: { min: 3, max: 8 }, cue: "Resigned: lower, narrower, slower. 吧 drops away." },
  { id: "em-annoyed", zh: "你怎么又迟到了？", en: "How are you late again?", kind: "emotion", band: { min: 6, max: 12 }, cue: "Annoyed: stress 又, clipped and firm, no sing-song." },
  { id: "em-surprised", zh: "真的假的？", en: "For real?", kind: "emotion", band: { min: 7, max: 12 }, cue: "Surprised: higher overall register; 假 stays a clean third tone." },
  { id: "em-calm", zh: "没事儿，别担心。", en: "It's fine, don't worry.", kind: "emotion", band: { min: 4, max: 9 }, cue: "Reassuring: steady and warm, small range, unhurried." },
];

export const INTONATION_ITEMS: IntonationItem[] = [...fromDrill, ...emotions];

export type IntonationCheck = { rangeVerdict: "flat" | "in_band" | "wide"; finalRiseSt: number | null; messages: string[] };

/**
 * Range vs the item's band, plus the final-syllable check: how far the end of the last
 * syllable sits above the utterance median (semitones).
 */
export function checkIntonation(item: Pick<IntonationItem, "kind" | "band" | "zh">, rangeSt: number, contour: StPoint[], spans: TimeSpan[]): IntonationCheck {
  const messages: string[] = [];
  const rangeVerdict = rangeSt < item.band.min ? "flat" : rangeSt > item.band.max ? "wide" : "in_band";
  if (rangeVerdict === "flat") messages.push(`Your pitch moved ${rangeSt.toFixed(1)} semitones; aim for ${item.band.min} to ${item.band.max}. Give the tones more room.`);
  if (rangeVerdict === "wide") messages.push(`Your pitch swung ${rangeSt.toFixed(1)} semitones; Mandarin sits around ${item.band.min} to ${item.band.max} here. Excited English swoops sound theatrical in Chinese.`);
  if (rangeVerdict === "in_band") messages.push(`Range ${rangeSt.toFixed(1)} semitones: right in the ${item.band.min}-${item.band.max} band.`);

  const voiced = contour.filter((p) => p.st !== null).map((p) => p.st!);
  const last = spans[spans.length - 1];
  let finalRiseSt: number | null = null;
  if (last && voiced.length > 5) {
    const tail = contour.filter((p) => p.st !== null && p.t >= last.start + (last.end - last.start) * 0.6 && p.t <= last.end).map((p) => p.st!);
    if (tail.length) finalRiseSt = Math.round((median(tail) - median(voiced)) * 10) / 10;
  }
  if (finalRiseSt !== null) {
    if (item.kind === "question_ma" && finalRiseSt > 4) messages.push(`吗 rose ${finalRiseSt} semitones, an English-style question tune. 吗 already makes it a question: keep it short and light.`);
    else if (item.kind === "question_ma") messages.push("吗 stayed light, no English-style rise. That's how natives ask.");
    if (item.kind === "echo_question" && finalRiseSt < 1) messages.push("With no 吗, lift the last word a little higher so it sounds like a question.");
    if (item.kind === "particle" && finalRiseSt > 3) messages.push("The final particle rose. Keep 吧/啊/呢 short and let them fall away; a rising, drawn-out particle sounds cutesy.");
  }
  return { rangeVerdict, finalRiseSt, messages };
}
