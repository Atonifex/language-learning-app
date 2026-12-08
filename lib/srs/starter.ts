/**
 * Starter deck from the curriculum packs, so the cards system is useful (and every
 * card type is visible) before a Pleco import or a first story. Picks items that hit
 * Ivan's goals: family etiquette, male register, fast speech, travel and a handful of
 * the advanced structures he wants for longer sentences.
 *
 * Loaded on demand (dynamic imports) so the content JSON never weighs on first paint.
 */
import type { BilingualLine } from "@/lib/schemas";
import { createNotesFromItems, type CreateResult, type NoteItem } from "./factory";

type PackItem = { id: string; kind: string; zh: string; pinyin?: string; en: string; notes?: string; register?: NoteItem["register"]; hsk?: number; tags?: string[]; examples?: BilingualLine[] };
type Pattern = { id: string; pattern: string; pinyin: string; hsk: number; meaning_en: string; usage_notes: string; examples: BilingualLine[] };
type FastSpeech = { id: string; careful: string; natural: string; carefulPinyin: string; naturalRomanization: string; en: string; notes: string; verified: boolean };

/** Patterns most useful for Ivan's goal of longer, more complex sentences. */
const STARTER_PATTERNS = ["jiranjiu", "chufeifouze", "yaobushi", "buguandou", "fanzheng", "jishiye", "yuqiburu", "napaye"];

function firstSentence(text?: string): string | undefined {
  if (!text) return undefined;
  const s = text.split(/(?<=[.!?])\s/)[0] ?? text;
  return s.length > 140 ? `${s.slice(0, 139)}…` : s;
}

export async function seedStarterDeck(): Promise<CreateResult> {
  const [family, male, travel, feelings, fast, patterns] = await Promise.all([
    import("@/content/zh/curriculum/packs/family-etiquette.json"),
    import("@/content/zh/curriculum/packs/male-register.json"),
    import("@/content/zh/curriculum/packs/travel.json"),
    import("@/content/zh/curriculum/packs/feelings-relationships.json"),
    import("@/content/zh/curriculum/fast-speech.json"),
    import("@/content/zh/curriculum/patterns.json"),
  ]);
  const items: NoteItem[] = [];
  const fromPack = (pack: { items: PackItem[] }, take: number, filter: (i: PackItem) => boolean, tag: string) => {
    for (const i of pack.items.filter(filter).slice(0, take)) {
      const kind = i.kind === "register" ? "register" : i.kind === "sentence" ? "sentence" : i.kind === "word" ? "word" : "chunk";
      items.push({
        kind, zh: i.zh, en: i.en, pinyin: i.pinyin, register: i.register, hsk: i.hsk, usageNote: firstSentence(i.notes),
        sentences: (i.examples ?? []).slice(0, 2), tags: ["starter", tag, ...(i.tags ?? [])], sourceRef: `curriculum:${i.id}`,
      });
    }
  };
  fromPack(family.default as { items: PackItem[] }, 10, (i) => i.kind === "chunk" || i.kind === "word", "family");
  // Only "add" items: the "avoid" ones (cutesy particles) are taught as contrasts in the Upgrade Report.
  fromPack(male.default as { items: PackItem[] }, 8, (i) => i.kind === "register" && (i.tags ?? []).includes("add"), "male_register");
  fromPack(male.default as { items: PackItem[] }, 4, (i) => i.kind === "chunk", "male_register");
  fromPack(travel.default as { items: PackItem[] }, 6, (i) => i.kind === "word" || i.kind === "chunk", "travel");
  fromPack(feelings.default as { items: PackItem[] }, 4, (i) => i.kind === "chunk" || i.kind === "sentence", "feelings");

  for (const f of (fast.default as FastSpeech[]).filter((x) => x.verified && x.careful !== x.natural).slice(0, 6)) {
    items.push({ kind: "fast_speech", zh: f.careful, en: f.en, pinyin: f.carefulPinyin, usageNote: `Heard as ${f.naturalRomanization}. ${firstSentence(f.notes) ?? ""}`.trim(), fastSpeech: { careful: f.careful, natural: f.natural }, tags: ["starter", "fast_speech"], sourceRef: `curriculum:${f.id}` });
  }
  const pats = patterns.default as Pattern[];
  for (const id of STARTER_PATTERNS) {
    const p = pats.find((x) => x.id === id);
    if (!p) continue;
    items.push({ kind: "pattern", zh: p.pattern, en: p.meaning_en, pinyin: p.pinyin, hsk: p.hsk, patternId: p.id, usageNote: firstSentence(p.usage_notes), sentences: p.examples.slice(0, 3), tags: ["starter", "pattern"], sourceRef: `curriculum:pattern:${p.id}` });
  }
  return createNotesFromItems(items, "curriculum");
}
