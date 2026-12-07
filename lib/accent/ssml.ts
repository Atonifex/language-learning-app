/**
 * Allowlisted SSML for Accent Lab clips that need an explicit pronunciation:
 *  - "drill:<setId>:<index>:<main|contrast>" neutral-tone pairs (东西 dōngxi vs dōngxī),
 *  - "family:<id>"  family-accent respellings (牛奶 → liu 2 lai 3),
 *  - "fast:<id>"    natural fast-speech forms (这个 → zhei 4 ge 5).
 *
 * The client only ever sends one of these ids. The server looks the item up in our
 * own content and builds the SSML here, so no client-supplied markup ever reaches
 * Azure (no SSML injection, no arbitrary voices or lengths on our bill).
 * Pure module: safe for the route handler, tests and the client (for fallbacks).
 */
import { isHan } from "@/lib/zh/text";
import { getDrill, needsSsml, parseContrast } from "./drills";
import { tonesFromPinyin } from "./expected";
import { getFamilyItem } from "./family";
import { getFastItem, NATURAL_RATE, NATURAL_SAPI } from "./fast-speech";

export type SsmlClip = {
  text: string; // plain text (what the browser voice reads in mock mode)
  ssmlInner: string; // body inside <prosody>, built by us
  rate?: number;
  display: string; // pinyin shown to the learner for this clip
};

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** "dōngxi" for 东西 → "dong 1 xi 5" (SAPI: toneless pinyin + digit, 5 = neutral, ü = v). */
export function sapiFromPinyin(zh: string, pinyin: string): string | null {
  const chars = [...zh].filter(isHan);
  const aligned = tonesFromPinyin(chars, pinyin);
  if (!aligned) return null;
  return aligned.pinyin
    .map((p, i) => {
      // Strip tone marks but keep the ü diaeresis (U+0308), then spell ü as v.
      const base = p.normalize("NFD").replace(/[̀́̄̌]/g, "").normalize("NFC").replace(/ü/g, "v");
      const t = aligned.tones[i] ?? 0;
      return `${base} ${t === 0 ? 5 : t}`;
    })
    .join(" ");
}

function phoneme(text: string, sapi: string): string {
  // SAPI strings are built from our own data, but validate the shape anyway.
  if (!/^[a-zv]+ [1-5]( [a-zv]+ [1-5])*$/.test(sapi)) throw new Error("bad sapi");
  return `<phoneme alphabet="sapi" ph="${sapi}">${escapeXml(text)}</phoneme>`;
}

export function resolveSsmlRef(ref: string): SsmlClip | null {
  const parts = ref.split(":");
  if (parts[0] === "drill" && parts.length === 4) {
    const drill = getDrill(parts[1]!);
    const item = drill?.items[Number(parts[2])];
    if (!drill || !item || !needsSsml(drill)) return null;
    const src = parts[3] === "contrast" ? parseContrast(item.contrastWith) : parts[3] === "main" ? { zh: item.zh, pinyin: item.pinyin } : null;
    if (!src) return null;
    const sapi = sapiFromPinyin(src.zh, src.pinyin);
    if (!sapi) return null;
    return { text: src.zh, ssmlInner: phoneme(src.zh, sapi), display: src.pinyin };
  }
  if (parts[0] === "family" && parts.length === 2) {
    const item = getFamilyItem(parts[1]!);
    if (!item) return null;
    return { text: item.respell, ssmlInner: phoneme(item.zh, item.sapi), display: item.accented };
  }
  if (parts[0] === "fast" && parts.length === 2) {
    const item = getFastItem(parts[1]!);
    const sapi = item ? NATURAL_SAPI[item.id] : undefined;
    if (!item || !sapi) return null;
    return { text: item.natural, ssmlInner: phoneme(item.natural, sapi), rate: NATURAL_RATE, display: item.naturalRomanization };
  }
  return null;
}
