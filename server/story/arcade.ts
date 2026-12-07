/**
 * Quick-play configs for the Arcade (every mini-game without a story). Each game gets
 * a pool of configs: the authored challenge configs from the complete bibles (already
 * audited, framed for real situations) plus configs built from the curriculum packs,
 * patterns and the fast-speech library. The Arcade picks one at random per play.
 */
import "server-only";
import type { GameId } from "@/lib/schemas";
import { getFastSpeech, getPacks, getPatterns, getPlayable, zhSlugs } from "./content";
import { chunkSentence } from "./drafts";

export type ArcadePools = Partial<Record<GameId, Record<string, unknown>[]>>;

function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

let cached: Promise<ArcadePools> | null = null;

export function arcadePools(): Promise<ArcadePools> {
  cached ??= build();
  return cached;
}

async function build(): Promise<ArcadePools> {
  const pools: ArcadePools = {};
  const add = (g: GameId, c: Record<string, unknown>) => { (pools[g] ??= []).push(c); };

  // 1. Authored challenge configs from complete stories.
  for (const slug of await zhSlugs()) {
    const s = await getPlayable(slug);
    if (s.status !== "complete") continue;
    for (const ch of s.chapters) for (const b of ch.beats) if (b.type === "challenge") add(b.game, { ...b.config, _from: `${s.title.en} · ch ${ch.number}`, _framing: b.framing });
  }

  // 2. Curriculum-derived configs.
  const packs = await getPacks();
  const patterns = [...(await getPatterns()).values()];
  for (const pack of packs) {
    const ws = pack.items.filter((i) => i.kind === "word" && [...i.zh].length >= 2 && [...i.zh].length <= 4 && /^\p{Script=Han}+$/u.test(i.zh));
    for (let k = 0; k + 6 <= ws.length && k < 18; k += 6) add("tone_sniper", { words: ws.slice(k, k + 6).map((w) => w.zh), _from: pack.title.en });
  }
  const slang = packs.find((p) => p.id === "internet-language")?.items.filter((i) => i.kind === "word") ?? [];
  for (let k = 0; k + 6 <= slang.length; k += 6) add("slang_decode", { items: slang.slice(k, k + 6).map((i) => ({ slang: i.zh, meaning: i.en })), _from: "Internet language pack" });

  const fast = (await getFastSpeech()).filter((f) => f.careful !== f.natural || f.naturalRomanization);
  for (let k = 0; k + 5 <= fast.length; k += 5) add("speed_decoder", { items: fast.slice(k, k + 5).map((f) => ({ careful: f.careful, natural: f.natural, romanization: f.naturalRomanization, en: f.en, notes: f.notes })), _from: "Fast-speech library" });

  for (const p of shuffle(patterns, 7).slice(0, 24)) {
    const ex = p.examples[0];
    if (!ex) continue;
    add("sentence_forge", { chunks: chunkSentence(ex.zh), answer: ex.zh, en: ex.en, _from: `Pattern ${p.pattern}` });
    add("shadow_chase", { line: ex.zh, en: ex.en, focus: [`${p.pattern}: ${p.meaning_en.split(/[.;—]/)[0]}`], _from: `Pattern ${p.pattern}` });
  }
  for (const p of shuffle(patterns, 11).slice(0, 12)) {
    const ex = p.examples[1] ?? p.examples[0];
    if (ex) add("upgrade_it", { plain: "", pattern: p.id, patternText: p.pattern, model: ex.zh, modelEn: ex.en, _from: `Pattern ${p.pattern}` });
  }
  const chengyu = packs.flatMap((p) => p.items).filter((i) => [...i.zh].length === 4 && /^\p{Script=Han}{4}$/u.test(i.zh) && i.tags.some((t) => /chengyu|idiom/.test(t)));
  if (chengyu.length >= 4) add("chengyu_duel", { pairs: chengyu.slice(0, 5).map((c) => ({ chengyu: c.zh, situation: c.en })), _from: "Curriculum chengyu" });

  for (const prompt of ["讲讲你上个周末做了什么，从早到晚。", "讲讲你第一次学中文的经历。", "讲讲你最难忘的一次旅行。"]) add("retell", { prompt, seconds: 45, _from: "Arcade" });
  for (const [prompt, position] of [["在家工作比去办公室上班好。", "for"], ["学外语，去那个国家住一年比在家上课有用。", "for"], ["年轻人应该早点儿结婚。", "against"]] as const) {
    add("debate_corner", { prompt, position, seconds: 60, suggestedConnectors: ["一方面…另一方面…", "与其…不如…", "毕竟", "之所以…是因为…"], _from: "Arcade" });
  }
  return pools;
}
