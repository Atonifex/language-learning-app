/**
 * Fact de-duplication that works for Chinese.
 *
 * The legacy code normalised facts with `/[^a-z0-9\s]/g` and compared space-separated
 * words, which deletes every Hanzi: all Chinese facts became "" and matched each
 * other, so memory collapsed to one fact (audit §4). Chinese has no spaces, so we
 * compare character bigrams instead: "伊万喜欢喝咖啡" and "伊万很喜欢喝咖啡" share most
 * bigrams (Jaccard ≈ 0.7) while "伊万会弹吉他" shares almost none.
 *
 * Mixed text works too: Latin words become tokens, Han runs become bigrams.
 */
import { normalizeZh } from "@/lib/zh/text";

const HAN = /\p{Script=Han}/u;

/** Bigram/word tokens: Han characters as overlapping bigrams, Latin/digits as lowercase words. */
export function factTokens(text: string): Set<string> {
  const norm = normalizeZh(text.toLowerCase());
  const out = new Set<string>();
  // normalizeZh strips spaces, so split Latin words on the original text first.
  for (const w of text.toLowerCase().normalize("NFKC").match(/[a-z0-9]+/g) ?? []) if (w.length > 1) out.add(`w:${w}`);
  const han = [...norm].filter((c) => HAN.test(c));
  if (han.length === 1) out.add(`c:${han[0]}`);
  for (let i = 0; i < han.length - 1; i++) out.add(`b:${han[i]}${han[i + 1]}`);
  return out;
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Two facts are "the same" if normalised text matches or their bigram Jaccard ≥ threshold. */
export function similarFacts(a: string, b: string, threshold = 0.5): boolean {
  const na = normalizeZh(a.toLowerCase());
  const nb = normalizeZh(b.toLowerCase());
  if (!na || !nb) return false; // never merge an empty fact into a real one
  if (na === nb) return true;
  // Containment counts only for facts long enough to be specific ("有女朋友" ⊂ "有女朋友叫小雨").
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  if (short.length >= 4 && long.includes(short)) return true;
  return jaccard(factTokens(a), factTokens(b)) >= threshold;
}
