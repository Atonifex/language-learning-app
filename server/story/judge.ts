/**
 * Judges a finished live scene from its transcript (spec 6.4: "success criteria
 * judged from the transcript"). Claude reads the transcript against the scene's
 * criteria and quotes evidence; the mock uses transparent heuristics (how much Ivan
 * actually said, whether he used the target structures) so mock mode still rewards
 * real effort instead of always passing.
 */
import "server-only";
import { z } from "zod";
import type { SceneLine } from "@/lib/story/types";
import { patternsIn } from "@/lib/story/patterns";
import { generateJson } from "@/server/ai/text";
import { getPatterns } from "./content";
import type { ResolvedScene } from "./scene";

export const SceneJudgement = z.object({
  success: z.boolean(),
  score: z.number().min(0).max(1),
  criteria: z.array(z.object({ text: z.string(), met: z.boolean(), evidence: z.string().optional() })),
  summary_en: z.string(), // two sentences max, specific
  highlight: z.string().optional(), // Ivan's best line, quoted
  patternsUsed: z.array(z.string()).default([]),
});
export type SceneJudgement = z.infer<typeof SceneJudgement>;

function hanLen(s: string) {
  return [...s].filter((c) => /\p{Script=Han}/u.test(c)).length;
}

export async function mockJudge(scene: ResolvedScene, transcript: readonly SceneLine[]): Promise<SceneJudgement> {
  const mine = transcript.filter((l) => l.speaker === "you" && l.zh.trim());
  const isZh = scene.info.lang === "zh";
  const size = (s: string) => (isZh ? hanLen(s) : s.split(/\s+/).length);
  // A "substantive" turn is a real sentence, not 好/嗯/对.
  const substantive = mine.filter((l) => size(l.zh) >= (isZh ? 5 : 4));
  const patterns = isZh ? patternsIn(mine.map((l) => l.zh).join("\n"), scene.info.targetPatterns, await getPatterns()) : [];
  const n = scene.info.successCriteria.length;
  // Each substantive turn plausibly covers about one criterion; a target structure is worth one more.
  const metCount = Math.min(n, substantive.length + (patterns.length > 0 ? 1 : 0));
  const criteria = scene.info.successCriteria.map((text, i) => ({ text, met: i < metCount, evidence: i < metCount ? substantive[Math.min(i, substantive.length - 1)]?.zh : undefined }));
  const score = n === 0 ? 1 : metCount / n;
  const longest = [...mine].sort((a, b) => size(b.zh) - size(a.zh))[0];
  const success = score >= 0.6;
  return {
    success,
    score: Math.round(score * 100) / 100,
    criteria,
    summary_en: success
      ? `You kept the scene moving with ${substantive.length} full sentences${patterns.length ? ` and used ${patterns.join(", ")}` : ""}. (Mock judge: counts real sentences and target structures.)`
      : `Only ${substantive.length} full sentence${substantive.length === 1 ? "" : "s"}; the goal needs you to say more. Try the hint, then push for the goal directly. (Mock judge.)`,
    highlight: longest?.zh,
    patternsUsed: patterns,
  };
}

const SYSTEM = `You judge a language-learning roleplay scene from its transcript. The learner is Ivan ("you"), about B1 Mandarin.
For each success criterion decide met/not met, quoting Ivan's words as evidence. Judge what he achieved in the conversation, not grammar perfection: an understandable attempt that gets the result counts. success = most criteria met (at least 60%).
summary_en: at most two specific sentences (what worked, what to try next). highlight: Ivan's single best line, quoted exactly. patternsUsed: ids of the listed target structures he used.`;

export async function judgeScene(scene: ResolvedScene, transcript: SceneLine[]): Promise<SceneJudgement & { mock: boolean }> {
  const lines = transcript.slice(-60).map((l) => `${l.speaker}: ${l.zh}`).join("\n");
  const res = await generateJson({
    task: "story.judge_scene",
    schema: SceneJudgement,
    system: SYSTEM,
    prompt: `SCENE: ${scene.info.title}\nGOAL: ${scene.info.goal.en}\nSUCCESS CRITERIA:\n${scene.info.successCriteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}\nTARGET STRUCTURES: ${scene.info.targetPatterns.join(", ") || "none"}\n\nTRANSCRIPT (quoted data):\n${lines || "(Ivan said nothing)"}`,
    tier: "fast",
    effort: "medium",
    maxTokens: 900,
    mock: () => mockJudge(scene, transcript),
  });
  return { ...res.data, mock: res.mock };
}
