/**
 * Learner profile and model. The profile holds settings Ivan chooses; the learner
 * model is what Primer infers (level, known words, skill scores, weak points). Every
 * generator (stories, news, Narrator lines) reads the learner model so content
 * adapts to him.
 */
import { z } from "zod";
import { HskLevel, LanguageCode, LevelBand } from "./common";

export const PinyinMode = z.enum(["off", "tap", "always"]);
export type PinyinMode = z.infer<typeof PinyinMode>;

export const Goal = z.enum(["family", "travel", "business", "social_media", "news"]);

export const Profile = z.object({
  id: z.string(),
  displayName: z.string().default("Ivan"),
  partnerName: z.string().default("小雨"),
  activeLang: LanguageCode.default("zh"),
  goals: z.array(Goal).default(["family", "travel", "business", "social_media", "news"]),
  targetRetention: z.number().min(0.7).max(0.97).default(0.9),
  newCardsPerDay: z.number().int().min(0).max(100).default(15),
  dailyMinutes: z.number().int().min(5).max(60).default(15),
  pinyinMode: PinyinMode.default("tap"),
  voicePrefs: z.object({ modelVoice: z.string().default("zh-CN-YunxiNeural"), preferMale: z.boolean().default(true), speed: z.number().default(1) }).default({ modelVoice: "zh-CN-YunxiNeural", preferMale: true, speed: 1 }),
  timezone: z.string().default("America/New_York"),
  theme: z.enum(["light", "dark"]).default("light"),
  onboardedAt: z.string().optional(),
  onboardingStep: z.string().optional(),
});
export type Profile = z.infer<typeof Profile>;

export const SkillScores = z.object({
  listening: z.number().min(0).max(100),
  reading: z.number().min(0).max(100),
  speaking: z.number().min(0).max(100),
  accent: z.number().min(0).max(100),
  register: z.number().min(0).max(100),
  fluency: z.number().min(0).max(100),
  complexity: z.number().min(0).max(100),
});
export type SkillScores = z.infer<typeof SkillScores>;

export const LearnerModel = z.object({
  estLevel: LevelBand,
  hskBand: HskLevel,
  knownWordCount: z.number().int().min(0),
  skillScores: SkillScores,
  weakPoints: z.array(z.string()).default([]),
  structuresUsed: z.array(z.string()).default([]), // pattern ids used unprompted in free speech
  updatedAt: z.string(),
});
export type LearnerModel = z.infer<typeof LearnerModel>;

export const DEFAULT_LEARNER_MODEL: LearnerModel = {
  estLevel: "B1",
  hskBand: 4,
  knownWordCount: 2500,
  skillScores: { listening: 65, reading: 55, speaking: 50, accent: 55, register: 40, fluency: 50, complexity: 35 },
  weakPoints: ["half_third", "neutral_tone", "n_ng", "complex_sentences", "male_register"],
  structuresUsed: [],
  updatedAt: new Date(0).toISOString(),
};
