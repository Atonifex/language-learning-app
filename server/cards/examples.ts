/**
 * Example sentences for imported words (Sort the Pile, spec 6.1): Claude writes two
 * natural sentences per word at Ivan's level so he studies words in context, not bare.
 * Batched (up to 10 words per call) on the fast tier, because ~300 kept words would
 * otherwise mean 300 calls.
 *
 * The mock returns plausible template sentences so the whole flow (cloze cards
 * included) works with no API key.
 */
import "server-only";
import { generateJson } from "@/server/ai/text";
import { ExamplesAi, ExamplesRequest } from "@/lib/srs/api-schemas";
import type { z } from "zod";

const SYSTEM = `You write example sentences for a Mandarin learner's flashcards.
Learner: adult man, about HSK 4 / CEFR B1, strong listening, wants natural everyday Mandarin.
Rules:
- For each word, write exactly 2 sentences in simplified Chinese that contain the exact word.
- 8 to 20 characters each, natural spoken Mandarin a native would really say, everyday contexts (family, friends, travel, food, work).
- Male-neutral register: no cutesy particles (no 嘛~, 人家, 呢~ softeners); casual is fine.
- Other words in the sentence should be easier than the target word (HSK level given).
- Give tone-marked pinyin for the whole sentence and a natural English translation.
- Return the words in the same order, using the word exactly as given in "zh".`;

type Req = z.output<typeof ExamplesRequest>;

/** Deterministic mock: two template frames that are grammatical for any part of speech. */
export function mockExamples(req: Pick<Req, "words">) {
  return {
    items: req.words.map((w) => ({
      zh: w.zh,
      sentences: [
        { zh: `“${w.zh}”这个词我昨天在书上看到了。`, pinyin: `“${w.pinyin ?? w.zh}” zhège cí wǒ zuótiān zài shū shang kàndào le.`, en: `I came across the word "${w.en.split(";")[0]}" in a book yesterday.` },
        { zh: `你能用“${w.zh}”说一句话吗？`, pinyin: `Nǐ néng yòng “${w.pinyin ?? w.zh}” shuō yí jù huà ma?`, en: `Can you say a sentence with "${w.en.split(";")[0]}"?` },
      ],
    })),
  };
}

export async function generateExamples(req: Req) {
  const list = req.words.map((w, i) => `${i + 1}. zh: ${w.zh} | pinyin: ${w.pinyin ?? "?"} | meaning: ${w.en}`).join("\n");
  const res = await generateJson({
    task: "cards.examples",
    schema: ExamplesAi,
    system: SYSTEM,
    prompt: `Learner's level: HSK ${req.hskBand}.\nWords:\n${list}`,
    tier: "fast",
    maxTokens: 2500,
    mock: () => mockExamples(req),
  });
  // Keep only sentences that really contain the word (the cloze card blanks it out).
  const wanted = new Set(req.words.map((w) => w.zh));
  const items = res.data.items
    .filter((it) => wanted.has(it.zh))
    .map((it) => ({ zh: it.zh, sentences: it.sentences.filter((s) => s.zh.includes(it.zh)).slice(0, 2) }))
    .filter((it) => it.sentences.length > 0);
  return { items, mock: res.mock };
}
