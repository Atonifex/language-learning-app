/**
 * Known-word sets for the comprehensibility check (validator: 85-95% known words).
 *
 * Preferred source: the client's own lexicon (Pleco import + triage), sent as a
 * compact word list. When the client has no lexicon yet, the server approximates an
 * HSK-band learner:
 *  1. data/lexicon/hsk30.json (built by `npm run data:lexicon`): every word at or
 *     below the learner's HSK band + 1 (Ivan passed HSK 5 once; real level ~4), or
 *  2. if that file isn't built, a "B1 corpus": every word in the authored, audited
 *     B1-B2 content (the complete bibles, pattern examples, pack examples). Authored
 *     content is pitched at 85-95% known for an HSK-4 reader, so its vocabulary is a
 *     reasonable stand-in for "words a B1 learner meets and knows".
 */
import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { words } from "@/lib/zh/text";
import { getPacks, getPatterns, loadBible, zhSlugs } from "./content";

/** Function words every B1 learner knows; never count these against a passage. */
export const CORE_WORDS = [..."的了是我你他她它们在有不没也都就还很太吗呢吧啊呀哦嗯和跟对说去来到这那个一二三四五六七八九十百千万几多少要会能想看听做吃喝走给让把被从过着得地上下里外大小好人家天年月日点分"].concat(
  ["我们", "你们", "他们", "什么", "怎么", "为什么", "因为", "所以", "但是", "可是", "如果", "就是", "还是", "或者", "已经", "现在", "今天", "明天", "昨天", "时候", "知道", "觉得", "可以", "应该", "没有", "一下", "一点儿", "一起", "这么", "那么", "这样", "那样", "自己", "东西", "地方", "朋友", "喜欢", "谢谢", "不好意思", "对不起", "没事", "行", "好吧", "那个", "这个", "哪儿", "这儿", "那儿", "然后", "其实", "真的", "非常", "特别"],
);

let approx: Promise<Set<string>> | null = null;

async function hskSet(band: number): Promise<Set<string> | null> {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), "data", "lexicon", "hsk30.json"), "utf8");
    const list = JSON.parse(raw) as { zh: string; hsk: number }[];
    const set = new Set<string>(CORE_WORDS);
    for (const w of list) if (w.hsk <= band + 1) { set.add(w.zh); for (const ch of w.zh) set.add(ch); }
    return set;
  } catch {
    return null;
  }
}

async function corpusSet(): Promise<Set<string>> {
  const set = new Set<string>(CORE_WORDS);
  const add = (t: string | undefined) => { if (t) for (const w of words(t)) set.add(w); };
  for (const slug of await zhSlugs()) {
    const b = await loadBible(slug);
    if (b.meta.status !== "complete") continue;
    for (const a of b.acts) for (const c of a.chapters) for (const beat of c.beats) {
      if (beat.type === "narration" || beat.type === "cliffhanger") beat.text.forEach((l) => add(l.zh));
      if (beat.type === "dialogue") beat.lines.forEach((l) => add(l.zh));
      if (beat.type === "choice") beat.options.forEach((o) => add(o.zh));
    }
  }
  for (const p of (await getPatterns()).values()) p.examples.forEach((e) => add(e.zh));
  for (const pack of await getPacks()) for (const it of pack.items) it.examples.forEach((e) => add(e.zh));
  return set;
}

/** Server-side approximation for a learner at `hskBand` (cached per process). */
export async function approxKnownSet(hskBand = 4): Promise<Set<string>> {
  approx ??= hskSet(hskBand).then((s) => s ?? corpusSet());
  return approx;
}

/** Client list when it is big enough to mean something, else the approximation. */
export async function knownSetFor(clientKnown: readonly string[] | undefined, hskBand = 4): Promise<Set<string>> {
  if (clientKnown && clientKnown.length >= 300) return new Set([...CORE_WORDS, ...clientKnown]);
  return approxKnownSet(hskBand);
}
