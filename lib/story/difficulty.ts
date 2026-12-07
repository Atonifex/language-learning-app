/**
 * Difficulty dial per story (spec 6.4): B1, B1+ or B2. One setting moves three
 * levers together so Ivan never has to tune them separately:
 *  - speech rate of character audio (0.85 → 1.1),
 *  - pinyin support default (always → tap → off),
 *  - hint availability (English hints and how many live-scene hints).
 */
import type { LevelBand, PinyinMode } from "@/lib/schemas";
import type { DialLevel } from "./types";

export type DialSettings = {
  level: DialLevel;
  rate: number;
  pinyin: PinyinMode;
  /** Whether choice options can reveal English before choosing. */
  englishHints: boolean;
  /** Live-scene hint presses allowed (each press goes simpler Chinese → English). */
  sceneHints: number;
  label: string;
};

export const DIALS: Record<DialLevel, DialSettings> = {
  B1: { level: "B1", rate: 0.85, pinyin: "always", englishHints: true, sceneHints: 6, label: "Gentle: slower voices, pinyin on, English hints" },
  "B1+": { level: "B1+", rate: 0.95, pinyin: "tap", englishHints: true, sceneHints: 3, label: "Natural: near-normal speed, tap for pinyin" },
  B2: { level: "B2", rate: 1.1, pinyin: "off", englishHints: false, sceneHints: 1, label: "Native: full speed, no pinyin, one hint" },
};

/** Default dial from the story's level band. */
export function defaultDial(level: LevelBand): DialLevel {
  if (level === "B2" || level === "B2+" || level === "C1") return "B2";
  if (level === "B1+") return "B1+";
  return "B1";
}

/** Final speaking rate for a character: dial rate × the character's own pace. */
export function voiceRate(dial: DialSettings, characterRate?: number): number {
  return Math.max(0.5, Math.min(1.5, Math.round(dial.rate * (characterRate ?? 1) * 100) / 100));
}
