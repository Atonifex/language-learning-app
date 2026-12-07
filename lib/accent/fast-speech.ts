/**
 * Fast-speech decoder library: careful vs natural pairs (这样 → 酱, 我们 → m'men…).
 * Content lives in content/zh/curriculum/fast-speech.json; items stay marked
 * "unverified" in the UI until the curriculum auditor sets verified: true.
 *
 * Natural audio: TTS of the natural written form at a faster rate. Where the natural
 * form is itself a standard syllable sequence (这个 → zhèige, 没有 → méiyou), an SSML
 * <phoneme> override gives a truer clip than speed alone; those overrides are listed
 * here and built server-side by app/api/accent/tts-ssml (never raw client SSML).
 */
import { z } from "zod";
import raw from "@/content/zh/curriculum/fast-speech.json";
import { FastSpeechItem } from "@/lib/schemas";

export const FAST_ITEMS: FastSpeechItem[] = z.array(FastSpeechItem).parse(raw);

/** Natural-form pronunciations Azure can say exactly (SAPI: pinyin + tone digit, 5 = neutral). */
export const NATURAL_SAPI: Record<string, string> = {
  "fs-zhege": "zhei 4 ge 5",
  "fs-nage": "nei 4 ge 5",
  "fs-nage-which": "nei 3 ge 5",
  "fs-meiyou": "mei 2 you 5",
  "fs-duoshao": "duo 1 shao 5",
  "fs-gaosu": "gao 4 su 5",
};

/** Natural speech is roughly a third faster than careful citation speech. */
export const NATURAL_RATE = 1.3;
export const CAREFUL_RATE = 0.9;

export function getFastItem(id: string): FastSpeechItem | undefined {
  return FAST_ITEMS.find((i) => i.id === id);
}

/** Four careful-form options for the "what did they say?" game (deduplicated by text). */
export function fastOptions(item: FastSpeechItem, seed = 0): { id: string; label: string; correct: boolean }[] {
  const seen = new Set([item.careful]);
  const opts = [{ id: item.id, label: item.careful, correct: true }];
  const pool = FAST_ITEMS.filter((i) => i.id !== item.id);
  for (let k = 0; opts.length < 4 && k < pool.length * 2; k++) {
    const o = pool[(seed * 7 + k * 5 + item.id.length) % pool.length]!;
    if (seen.has(o.careful)) continue;
    seen.add(o.careful);
    opts.push({ id: o.id, label: o.careful, correct: false });
  }
  const r = (seed + item.careful.length) % opts.length;
  return [...opts.slice(r), ...opts.slice(0, r)];
}
