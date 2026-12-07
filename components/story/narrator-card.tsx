"use client";
/**
 * 说书人, the Narrator (spec 6.2): one short bilingual line at the openings and endings
 * of sessions, stories and chapters, aware of the learner model (weak points,
 * structures he has started using). Falls back to nothing (never an error) if the
 * route is unavailable, because the Narrator is flavour, not a gate.
 */
import { useEffect, useState } from "react";
import { z } from "zod";
import { postJson } from "@/lib/client/api";
import { getLearnerModel } from "@/lib/local/profile";
import { speak } from "@/lib/audio/speak";
import { ZhText } from "@/components/zh/zh-text";
import type { PinyinMode } from "@/lib/schemas";

const Line = z.object({ zh: z.string(), en: z.string(), mood: z.string().optional() });
type Line = z.infer<typeof Line>;
export type NarratorMomentId = "session_open" | "story_intro" | "chapter_intro" | "chapter_end" | "story_end";

export function NarratorCard({ moment, story, partnerName, pinyin, compact }: {
  moment: NarratorMomentId;
  story?: { slug: string; title: { zh: string; en: string }; tagline?: string; chapterTitle?: { zh: string; en: string }; chapterNumber?: number; cliffhanger?: string };
  partnerName?: string;
  pinyin?: PinyinMode;
  compact?: boolean;
}) {
  const [line, setLine] = useState<Line | null>(null);
  const [en, setEn] = useState(false);
  const key = `${moment}:${story?.slug ?? ""}:${story?.chapterNumber ?? ""}`;
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const m = await getLearnerModel();
        const body = {
          moment,
          learnerModel: { estLevel: m.estLevel, hskBand: m.hskBand, structuresUsed: m.structuresUsed.slice(0, 40) },
          weakPoints: m.weakPoints.slice(0, 8),
          story: story ? { ...story, title: { zh: story.title.zh.slice(0, 40), en: story.title.en.slice(0, 80) }, tagline: story.tagline?.slice(0, 300), cliffhanger: story.cliffhanger?.slice(0, 300) } : undefined,
          partnerName: partnerName && partnerName.length <= 16 ? partnerName : undefined,
          date: new Date().toISOString().slice(0, 10),
        };
        const r = await postJson("/api/story/narrator", body, Line);
        if (alive) setLine(r);
      } catch { /* the Narrator is optional */ }
    })();
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- one line per moment

  if (!line) return null;
  return (
    <figure className={`rounded-3xl border border-gold/30 bg-gold-tint ${compact ? "p-3" : "p-4"}`} data-testid="narrator">
      <figcaption className="mb-1 flex items-center gap-2 text-sm font-bold text-gold"><span aria-hidden>📜</span> 说书人 · The Narrator</figcaption>
      <div className="flex items-start gap-1 text-ink">
        <div className="flex-1"><ZhText text={line.zh} size="md" pinyinMode={pinyin} /></div>
        <button type="button" onClick={() => void speak(line.zh, { voice: "zh-CN-YunyeNeural", rate: 0.9 })} className="grid min-h-11 min-w-11 place-items-center rounded-full text-gold hover:bg-paper" aria-label="Hear the Narrator">🔊</button>
      </div>
      {en ? <p className="mt-1 text-base italic text-ink">{line.en}</p> : <button type="button" className="min-h-11 text-sm font-semibold text-gold" onClick={() => setEn(true)}>English</button>}
    </figure>
  );
}
