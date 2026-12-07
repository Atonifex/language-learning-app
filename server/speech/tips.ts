/**
 * Turns per-syllable scores into ONE specific, actionable tip (spec 6.6 layer 3:
 * "你 here is a half third tone: drop low and stay there"). Rules are ordered by how
 * often they matter for an English-speaking B1 learner, mirroring the error profile in
 * the learner model (half third, neutral tone, -n/-ng, ü, aspiration).
 */
import type { SyllableScore } from "@/lib/schemas";

export function pronunciationTip(syl: SyllableScore[]): string {
  if (syl.length === 0) return "Say the whole sentence so I can score each syllable.";
  const weakest = [...syl].map((s, i) => ({ ...s, i })).sort((a, b) => a.accuracy - b.accuracy)[0]!;
  if (weakest.accuracy >= 85) return "Clean. Next time, push the speed slightly and keep the same tones.";
  const next = syl[weakest.i + 1];
  const p = weakest.pinyin;
  if (weakest.expectedTone === 3 && next && next.expectedTone === 3) {
    return `${weakest.char} sits before another third tone, so it becomes a rising second tone: ${p} → rise like a question.`;
  }
  if (weakest.expectedTone === 3 && next) {
    return `${weakest.char} here is a half third tone: drop low and stay there, no rise back up.`;
  }
  if (weakest.expectedTone === 0) {
    return `${weakest.char} is neutral: make it short and light, pitched just after the syllable before it.`;
  }
  if (/ü|ǖ|ǘ|ǚ|ǜ/.test(p) || /^(nü|lü)/.test(p)) {
    return `${weakest.char} has ü: say "ee" and round your lips tight without moving your tongue.`;
  }
  if (/ng$/.test(p.normalize("NFD").replace(/\p{M}/gu, ""))) {
    return `${weakest.char} ends in -ng: let the back of the tongue close at the soft palate, jaw a bit open.`;
  }
  if (/n$/.test(p.normalize("NFD").replace(/\p{M}/gu, ""))) {
    return `${weakest.char} ends in -n: tongue tip touches behind the top teeth, keep it short and front.`;
  }
  if (/^[bdg]/.test(p)) {
    return `${weakest.char} starts unaspirated: no puff of air (hold a tissue in front of your mouth, it shouldn't move).`;
  }
  if (weakest.expectedTone === 4) return `${weakest.char} is fourth tone: start high and drop fast, like a firm "No!".`;
  if (weakest.expectedTone === 2) return `${weakest.char} is second tone: start mid and rise, like "huh?".`;
  if (weakest.expectedTone === 1) return `${weakest.char} is first tone: hold it high and flat, like a sung note.`;
  return `Focus on ${weakest.char} (${p}): listen to the model once more, then copy its pitch shape.`;
}
