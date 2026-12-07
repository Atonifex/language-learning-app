/**
 * Fake-word traps for the yes/no vocabulary grid (spec 6.1: "fake-word traps to
 * calibrate honesty"). In a yes/no vocabulary-size test, a learner who says "yes" to
 * words he only half-recognises inflates the score. Mixing in plausible non-words
 * measures that tendency (the false-alarm rate), and lib/placement/estimate.ts
 * corrects the score for it.
 *
 * A good trap looks exactly like a real word at the same level:
 *  - two characters, like most real HSK words (one-character traps would stand out),
 *  - built from characters of that level, each in a position it really occupies
 *    (the first character is one that starts real words, the second one that ends
 *    them), so 学 + 桌 → 学桌 "looks" like Chinese,
 *  - and NOT a real word: not in CC-CEDICT or HSK 3.0, not the reverse of a real
 *    word, and not a two-character piece of any longer real word (国际化 → 际化), so
 *    an honest "yes" can't be explained by a word he really knows.
 *
 * Generation is deterministic (seeded) and pure. The browser never loads the 4 MB
 * dictionary: the bank in fake-words.json is generated once with the full
 * dictionary, and fake-words.test.ts re-checks every entry against cedict-lite and
 * hsk30 and that the file matches this generator's output (UPDATE_FAKE_WORDS=1
 * rewrites it).
 */
import { mulberry32, shuffle } from "./rng";

export type LevelWord = { zh: string; hsk: number };

const HAN_2 = /^\p{Script=Han}{2}$/u;

/** Real two-character words (the shape we test and imitate). */
export function isTwoHan(zh: string): boolean {
  return HAN_2.test(zh);
}

/**
 * Everything a trap must avoid: each real headword, its reverse, and every
 * two-character substring of longer headwords.
 */
export function blockedPairs(headwords: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const w of headwords) {
    const cs = [...w];
    if (cs.length === 2) {
      out.add(w);
      out.add(cs[1]! + cs[0]!);
    } else if (cs.length > 2) {
      for (let i = 0; i + 1 < cs.length; i++) out.add(cs[i]! + cs[i + 1]!);
    }
  }
  return out;
}

/**
 * Characters that are words on their own and glue onto almost anything (pronouns,
 * numbers, particles, very common verbs and adjectives, directionals). 她 + 吃 is
 * not a dictionary word but it IS a phrase he knows, so an honest "yes" would count
 * as a false alarm. Keeping them out of traps keeps the honesty check honest.
 */
export const FREE_CHARS = new Set([..."我你他她它您们的地得了着过吗呢吧啊呀嘛不没别在有是这那哪谁什么怎个些每各几第一二两三四五六七八九十百千万半大小多少长短高低好坏新老旧早晚上下中里外前后左右来去出进回起开到对被把给让叫跟和与同及等当打无也都就很太最更还又再才只要会能可想用做走说看听吃喝住坐站买卖找送拿放写读学教问答爱自先从向往为而以之其所者于非则即此何今明昨年月日天时分点"]);

/** Per-level positional character pools from the real two-character words. */
export function positionalPools(words: readonly LevelWord[]): Map<number, { first: string[]; second: string[] }> {
  const pools = new Map<number, { first: Set<string>; second: Set<string> }>();
  for (const w of words) {
    if (!isTwoHan(w.zh)) continue;
    const p = pools.get(w.hsk) ?? { first: new Set<string>(), second: new Set<string>() };
    const [a, b] = [...w.zh];
    if (!FREE_CHARS.has(a!)) p.first.add(a!);
    if (!FREE_CHARS.has(b!)) p.second.add(b!);
    pools.set(w.hsk, p);
  }
  // Sorted so the output depends only on the word list, never on its order.
  return new Map([...pools].map(([lvl, p]) => [lvl, { first: [...p.first].sort(), second: [...p.second].sort() }]));
}

export type FakeWordBank = Record<string, string[]>; // "1".."7" → fake words

/**
 * Deterministically build `perLevel` fake words for every level present in `words`.
 * `isBlocked` says whether a candidate is (or could pass for) a real word.
 */
export function generateFakeWords(opts: { words: readonly LevelWord[]; isBlocked: (pair: string) => boolean; perLevel: number; seed: number }): FakeWordBank {
  const pools = positionalPools(opts.words);
  const bank: FakeWordBank = {};
  const used = new Set<string>();
  for (const level of [...pools.keys()].sort((a, b) => a - b)) {
    const { first, second } = pools.get(level)!;
    const rng = mulberry32(opts.seed * 31 + level);
    const out: string[] = [];
    // Walk shuffled firsts × shuffled seconds; bounded, so a tiny pool can't loop forever.
    const firsts = shuffle(first, rng);
    for (let tries = 0; out.length < opts.perLevel && tries < opts.perLevel * 400; tries++) {
      const a = firsts[tries % firsts.length]!;
      const b = second[Math.floor(rng() * second.length)]!;
      const pair = a + b;
      if (a === b || used.has(pair) || opts.isBlocked(pair)) continue;
      // One appearance per character per level, so a trap's characters don't repeat
      // and give the trick away.
      if (out.some((w) => w.includes(a) || w.includes(b))) continue;
      used.add(pair);
      out.push(pair);
    }
    bank[String(level)] = out;
  }
  return bank;
}

/** Seed and size used for the committed bank (fake-words.json). */
export const BANK_SEED = 20261207;
export const BANK_PER_LEVEL = 16;
