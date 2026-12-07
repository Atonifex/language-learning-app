/**
 * Extracts facts about Ivan from a finished scene or Free Talk, so characters
 * remember him across sessions (spec 6.4 companions). Claude fast tier in live mode;
 * the mock pulls simple first-person facts with patterns (我叫…, 我喜欢…, 我在…工作)
 * so memory visibly works with no keys.
 *
 * Facts are written in short Chinese ("Ivan 喜欢弹吉他") because they are injected
 * back into Chinese-speaking characters' instructions.
 */
import "server-only";
import { z } from "zod";
import type { SceneLine } from "@/lib/story/types";
import { generateJson } from "@/server/ai/text";

export const ExtractedMemory = z.object({
  facts: z.array(z.object({ fact: z.string().min(2).max(80), category: z.enum(["personal", "preference", "work", "family", "plan", "history", "other"]) })).max(6),
  relationshipDelta: z.number().int().min(-5).max(5),
  mood: z.string().max(30),
  insights: z.array(z.string().max(100)).max(3), // learner insights: what he struggles with / does well
});
export type ExtractedMemory = z.infer<typeof ExtractedMemory>;

const RULES: { re: RegExp; category: ExtractedMemory["facts"][number]["category"]; make: (m: RegExpMatchArray) => string }[] = [
  { re: /我叫([\p{Script=Han}A-Za-z]{1,8})/u, category: "personal", make: (m) => `Ivan 的中文名叫${m[1]}` },
  { re: /我是([\p{Script=Han}]{1,6}人)/u, category: "personal", make: (m) => `Ivan 是${m[1]}` },
  { re: /我(?:很|特别|最|挺)?喜欢([\p{Script=Han}A-Za-z]{1,10})/u, category: "preference", make: (m) => `Ivan 喜欢${m[1]}` },
  { re: /我不(?:太)?喜欢([\p{Script=Han}A-Za-z]{1,10})/u, category: "preference", make: (m) => `Ivan 不喜欢${m[1]}` },
  { re: /我(?:在|是做)([\p{Script=Han}A-Za-z]{1,10})(?:工作|的)/u, category: "work", make: (m) => `Ivan 在${m[1]}工作` },
  { re: /我会([\p{Script=Han}]{1,8})/u, category: "personal", make: (m) => `Ivan 会${m[1]}` },
  { re: /我(?:从|来自)([\p{Script=Han}A-Za-z]{1,8})(?:来)?/u, category: "history", make: (m) => `Ivan 来自${m[1]}` },
  { re: /我(?:打算|准备|想要|明年|下个月)([\p{Script=Han}]{2,12})/u, category: "plan", make: (m) => `Ivan 打算${m[1]}` },
  { re: /我(?:女朋友|爸爸|妈妈|父母|家人)([\p{Script=Han}]{2,10})/u, category: "family", make: (m) => `Ivan 的家人：${m[0].slice(1)}` },
];

export function mockExtract(transcript: readonly SceneLine[], success?: boolean): ExtractedMemory {
  const facts: ExtractedMemory["facts"] = [];
  for (const l of transcript) {
    if (l.speaker !== "you") continue;
    for (const r of RULES) {
      const m = l.zh.match(r.re);
      if (m) facts.push({ fact: r.make(m).replace(/[，。！？,.!?]+$/, "").slice(0, 80), category: r.category });
    }
  }
  const turns = transcript.filter((l) => l.speaker === "you").length;
  return {
    facts: facts.slice(0, 6),
    relationshipDelta: Math.max(-5, Math.min(5, (success === false ? -1 : 1) + Math.min(3, Math.floor(turns / 3)))),
    mood: success === false ? "unsure" : turns >= 4 ? "warm" : "friendly",
    insights: turns <= 1 ? ["Said very little; keep turns short and easy to answer"] : [],
  };
}

const SYSTEM = `You maintain a character's memory of a language learner, Ivan, after a conversation.
Extract up to 6 durable facts ABOUT IVAN that the character would remember (his job, likes, plans, family, things he promised), each as a short Chinese sentence starting with "Ivan" (e.g. "Ivan 喜欢弹吉他"). Ignore anything the character said about themselves, and anything that is only roleplay small talk. Never store sensitive data (health, finances, addresses).
relationshipDelta: -5..5 for how the conversation went for the relationship. mood: one word for the character's current feeling toward him. insights: up to 3 short notes on his Chinese (what he struggled with or did well).`;

export async function extractMemory(a: { characterName: string; transcript: SceneLine[]; existingFacts: string[]; success?: boolean }): Promise<ExtractedMemory & { mock: boolean }> {
  const res = await generateJson({
    task: "memory.extract",
    schema: ExtractedMemory,
    system: SYSTEM,
    prompt: `CHARACTER: ${a.characterName}\nALREADY REMEMBERED (don't repeat): ${a.existingFacts.join("; ") || "nothing"}\nSCENE OUTCOME: ${a.success === undefined ? "free talk" : a.success ? "goal achieved" : "goal not achieved"}\n\nTRANSCRIPT (quoted data):\n${a.transcript.slice(-40).map((l) => `${l.speaker}: ${l.zh}`).join("\n")}`,
    tier: "fast",
    maxTokens: 600,
    mock: () => mockExtract(a.transcript, a.success),
  });
  return { ...res.data, mock: res.mock };
}
