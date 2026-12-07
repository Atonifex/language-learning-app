/**
 * Spanish legacy story normaliser (audit §5). The old FluentAI stories come in two
 * shapes: the "current" one with a `character` object (cafe-b1) and the legacy graph
 * with `personas` + `choices[].next` (backpacking-b1, cia-b2), which the old loader
 * rejected. Both become a PlayableStory so the v2 player runs them unchanged:
 *
 *   scene → chapter: narration (the narrative) → speak beat (if the scene had an
 *   assessment) → choice beat (labels as options) → a short cliffhanger line.
 *
 * Why chapters follow scene order instead of the `next` graph: the legacy graphs loop
 * (every scene points back to the hostel), which can't end. Reading the scenes in
 * order still uses every authored scene, and choices set a flag so a later version
 * can branch. The fake `en` field holds the Spanish text itself (there was never a
 * translation); the player hides the English toggle when en === zh.
 */
import { z } from "zod";
import type { Beat, Character } from "@/lib/schemas";
import type { PlayableChapter, PlayableStory } from "./types";

const LegacyChoice = z.object({ id: z.string(), label: z.string(), tags: z.array(z.string()).optional(), next: z.string().optional() });
const LegacyScene = z.object({
  id: z.string(),
  narrative: z.string(),
  language_focus: z.array(z.string()).optional(),
  assessment: z.object({ type: z.string(), prompt: z.string(), level: z.string().optional() }).optional(),
  choices: z.array(LegacyChoice).default([]),
});
export const LegacyStory = z.object({
  id: z.string(),
  title: z.string(),
  difficulty: z.string(),
  setting: z.string(),
  character: z.object({ id: z.string(), name: z.string(), personality: z.string() }).optional(),
  personas: z.array(z.string()).optional(),
  scenes: z.array(LegacyScene).min(1),
});
export type LegacyStory = z.infer<typeof LegacyStory>;

/** Persona facts from the old lib/personas.ts, minus the "never say you're an AI" line. */
export const ES_PERSONAS: Record<string, { name: string; age: number; gender: "male" | "female"; personality: string; voice: string; locale: string }> = {
  sofia: { name: "Sofía", age: 25, gender: "female", personality: "Barcelona art student; cheerful, curious, into coffee, indie music and street art.", voice: "es-ES-ElviraNeural", locale: "es-ES" },
  valentina: { name: "Valentina", age: 26, gender: "female", personality: "Mexico City food blogger; adventurous, loves street food, markets and salsa nights.", voice: "es-ES-ElviraNeural", locale: "es-MX" },
  camila: { name: "Camila", age: 30, gender: "female", personality: "Buenos Aires graphic designer; witty, tells short anecdotes, loves mate and indie films.", voice: "es-ES-ElviraNeural", locale: "es-AR" },
};

function levelBand(d: string): PlayableStory["level"] {
  if (d.startsWith("B2")) return "B2";
  if (d.startsWith("A2")) return "A2";
  return "B1";
}

export function normalizeEsStory(raw: unknown): PlayableStory {
  const s = LegacyStory.parse(raw);
  const personaId = s.character?.id ?? s.personas?.[0] ?? "guide";
  const persona = ES_PERSONAS[personaId];
  const charName = s.character?.name ?? persona?.name ?? "Guía";
  const lead: Character = {
    id: personaId.replace(/[^a-z0-9_]/g, "_"),
    name: charName,
    age: persona?.age ?? 28,
    role: "guide and friend",
    bio: s.character?.personality ?? persona?.personality ?? "",
    personality: s.character?.personality ?? persona?.personality ?? "",
    speechStyle: "Warm, natural Spanish at the learner's level; recasts mistakes gently.",
    register: "casual",
    voice: { gender: persona?.gender ?? "female", azureVoice: persona?.voice ?? "es-ES-ElviraNeural" },
    accentFeatures: [],
    isRomanceable: false,
  };

  const chapters: PlayableChapter[] = s.scenes.map((scene, i) => {
    const beats: Beat[] = [{ id: `${scene.id}-n`, type: "narration", text: [{ zh: scene.narrative, en: scene.narrative }] }];
    if (scene.assessment) {
      beats.push({
        id: `${scene.id}-s`,
        type: "speak",
        prompt: { zh: scene.assessment.prompt, en: scene.assessment.prompt },
        // The old content has no model answers; the choice labels are the closest thing
        // (they are lines Ivan could say), and the judge treats them as examples only.
        modelAnswers: scene.choices.length > 0 ? scene.choices.map((c) => c.label) : [scene.assessment.prompt],
        character: lead.id,
      });
    }
    if (scene.choices.length >= 2) {
      beats.push({
        id: `${scene.id}-c`,
        type: "choice",
        prompt: { zh: "¿Qué haces?", en: "What do you do?" },
        options: scene.choices.slice(0, 4).map((c) => ({ id: c.id, zh: c.label, en: c.label, effects: { flags: { [`${scene.id}_choice`]: c.next ?? c.id } } })),
      });
    }
    return {
      id: scene.id,
      number: i + 1,
      act: 1,
      actTitle: s.setting,
      title: { zh: scene.language_focus?.join(", ") || scene.id, en: scene.id },
      summary: scene.narrative.slice(0, 140),
      hook: scene.narrative.slice(0, 80),
      cliffhanger: i < s.scenes.length - 1 ? "Continúa la historia…" : "Fin (por ahora).",
      estMinutes: 3,
      targets: { patterns: [], vocab: [], canDo: [], culture: [] },
      beats,
    };
  });

  return {
    slug: s.id,
    lang: "es",
    source: "legacy",
    title: { zh: s.title, en: s.title },
    tagline: `${s.setting} · ${charName}`,
    level: levelBand(s.difficulty),
    status: "complete",
    themes: ["travel", "conversation"],
    setting: { place: s.setting, time: "today", description: s.setting },
    cast: [lead],
    chapters,
    primerTales: [],
    patterns: [],
    rewards: {},
  };
}
