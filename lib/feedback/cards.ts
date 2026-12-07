/**
 * Upgrade Report → flashcards (spec 6.6 layer 4: "automatic cards"). Maps each priority
 * to card-factory NoteItems and hands them to lib/srs/factory `createNotesFromItems`,
 * which owns dedupe and card creation.
 *
 * Mapping:
 *  - every priority becomes a sentence note: front = the why (what to fix), back = the
 *    native version, with "you said" as the usage note so the card shows the contrast;
 *  - a priority tied to a curriculum pattern also feeds that pattern's note with the
 *    B2 sentence (dedupes by pattern id, so it merges into an existing pattern card).
 * We have no English translation of his sentence, so the why doubles as the prompt.
 */
import type { NoteItem } from "@/lib/srs/factory";
import { createNotesFromItems } from "@/lib/srs/factory";
import type { UpgradePriority } from "@/lib/schemas";
import { PATTERN_LABELS } from "./pattern-labels";

export function prioritiesToNoteItems(priorities: UpgradePriority[], lang: "zh" | "es" = "zh"): NoteItem[] {
  const items: NoteItem[] = [];
  for (const p of priorities) {
    const target = (p.natural || p.corrected).trim();
    if (!target) continue;
    const tags = ["upgrade", p.category, ...(p.pattern_id ? [p.pattern_id] : [])];
    items.push({
      kind: "sentence",
      zh: target,
      en: p.why,
      usageNote: `You said: ${p.said}`,
      sentences: p.advanced ? [{ zh: p.advanced, en: "B2 version" }] : [],
      tags,
      lang,
    });
    const label = p.pattern_id ? PATTERN_LABELS[p.pattern_id] : undefined;
    if (p.pattern_id && label) {
      items.push({
        kind: "pattern",
        zh: label,
        en: p.why,
        patternId: p.pattern_id,
        sentences: [{ zh: p.advanced || target, en: p.why }],
        tags,
        lang,
      });
    }
  }
  return items;
}

/** Default "Add to cards" action for <UpgradeReportView>. */
export function makeCardsFromPriorities(priorities: UpgradePriority[], lang: "zh" | "es" = "zh") {
  return createNotesFromItems(prioritiesToNoteItems(priorities, lang), "upgrade_report");
}
