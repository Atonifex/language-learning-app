/**
 * Leech rescue kit (spec 6.3: "Leeches (8 lapses): auto-suspend, then offer a
 * mnemonic, a fresh example and a placement in the next story chapter").
 *
 * A leech is a card he keeps failing; repeating it the same way doesn't work, so we
 * change the encoding: a vivid mnemonic, a new context sentence, and a story hook
 * (the story engine reads notes tagged `leech:story` and works the word into a scene,
 * because emotionally salient moments are remembered better).
 */
import "server-only";
import { generateJson } from "@/server/ai/text";
import { LeechAi, LeechRequest } from "@/lib/srs/api-schemas";
import type { z } from "zod";

type Req = z.output<typeof LeechRequest>;

const SYSTEM = `You help a Mandarin learner (adult man, about HSK 4) finally remember an item he keeps forgetting.
Return:
- mnemonic: one or two short sentences in English. Use the characters' components, their sound or a vivid image linking form, sound and meaning. Concrete and a little funny beats abstract. Max 40 words.
- example: one fresh, natural sentence (simplified Chinese, 8-20 characters) using the item in a new, everyday context, plus tone-marked pinyin and English. Male-neutral register. Must differ from the sentence he already has.
- storyHook: one English line describing a moment in a story where a character could naturally use the item.`;

export function mockLeech(req: Pick<Req, "zh" | "en" | "pinyin">) {
  const gloss = req.en.split(";")[0] ?? req.en;
  return {
    mnemonic: `Picture ${req.zh} written huge on a red banner at a family dinner, and everyone shouting "${req.pinyin ?? req.zh}!" when they mean "${gloss}".`,
    example: { zh: `我老是忘了“${req.zh}”，这次一定记住。`, pinyin: `Wǒ lǎoshi wàng le “${req.pinyin ?? req.zh}”, zhè cì yídìng jìzhù.`, en: `I keep forgetting "${gloss}"; this time I'll remember it.` },
    storyHook: `Her father uses "${req.zh}" at dinner and waits to see if you understand.`,
  };
}

export async function leechKit(req: Req) {
  const res = await generateJson({
    task: "cards.leech",
    schema: LeechAi,
    system: SYSTEM,
    prompt: `Item: ${req.zh}${req.pinyin ? ` (${req.pinyin})` : ""}\nKind: ${req.kind}\nMeaning: ${req.en}${req.knownSentence ? `\nSentence he already has: ${req.knownSentence}` : ""}`,
    tier: "fast",
    maxTokens: 600,
    mock: () => mockLeech(req),
  });
  return { ...res.data, mock: res.mock };
}
