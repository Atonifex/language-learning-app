/**
 * News Desk item (spec 6.9). We store only the title, link and a short excerpt
 * (max 2 sentences) from the source, plus Primer's own graded rewrite. Never the
 * full article.
 */
import { z } from "zod";
import { BilingualLine } from "./common";

export const OutletType = z.enum(["state_media", "commercial", "international", "independent"]);

export const GradedVersion = z.object({
  level: z.enum(["B1", "B2"]),
  title: z.string(),
  body: z.string(), // ~250 chars at B1, ~400 at B2
  keyVocab: z.array(BilingualLine).max(12),
  questions: z.array(z.object({ q: z.string(), options: z.array(z.string()).min(2).max(4), answer: z.number().int().min(0), why: z.string() })).length(3),
  discussionPrompt: BilingualLine,
  contextEn: z.string(), // background toggle
});
export type GradedVersion = z.infer<typeof GradedVersion>;

export const NewsItem = z.object({
  id: z.string(),
  source: z.string(),
  outletType: OutletType,
  url: z.string().url(),
  title: z.string(),
  publishedAt: z.string(),
  topic: z.enum(["business_tech", "china_us", "travel_culture", "society", "local"]),
  originalExcerpt: z.string().max(240),
  graded: z.array(GradedVersion).min(1),
});
export type NewsItem = z.infer<typeof NewsItem>;
